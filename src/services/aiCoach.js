/*
  Everything that has to do with the AI coach. askCoach() sends the learner's
  message to Gemini and returns the reply in the format below. If mock mode is
  on or the request fails, a simple rule-based reply in the same format is
  used instead.

  The browser never talks to Gemini directly and never sees the API key. It
  sends the request to our own server function (api/coach.js), which adds the
  key and forwards it to Gemini.

  Reply format:
    chat_reply        string
    prompt_level      1 | 2 | 3
    prompt_feedback   string, max 15 words
    updated_concepts  { [keyTerm]: "yellow" | "green" }, only upgrades
    unlock_continue   boolean
    source            "gemini" | "mock" | "mock-fallback" | "template"
    usage             token usage (Gemini replies only)
    error, errorKind  why Gemini failed (fallback replies only)
*/

import { readRange } from "../utils/activityText.js";

// Our server function that holds the API key and forwards requests to Gemini
const COACH_API_URL = "/api/coach";

// Times are in milliseconds
const REQUEST_TIMEOUT_MS = 30000;
const MAX_RETRY_WAIT_MS = 20000; // longer waits are not retried
const MOCK_DELAY_MS = 700; // small delay so mock replies feel like a real chat

const MAX_HISTORY_MESSAGES = 30; // how many earlier chat messages Gemini gets

/*
  Asks the server if a Gemini API key is set and which model it uses.
  Returns { enabled, model }. If the server can't be reached (for example a
  static preview without the api folder), Gemini counts as not available.
*/
export async function fetchCoachStatus() {
  try {
    const response = await fetch(COACH_API_URL, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    return {
      enabled: data?.enabled === true,
      model: typeof data?.model === "string" ? data.model : null,
    };
  } catch (error) {
    console.warn(`[aiCoach] Could not check the coach server, using mock mode: ${error.message}`);
    return { enabled: false, model: null };
  }
}

/*
  The three levels a learner's message can get. label is the name used in the
  AI prompt, the other fields are texts shown in the app.
*/
export const PROMPT_LEVELS = {
  1: {
    label: "Passive",
    name: "Asking for answers",
    short: "Asking",
    guide: "Asking the coach to just give you the answer.",
  },
  2: {
    label: "Explorative",
    name: "Exploring",
    short: "Exploring",
    guide: "Asking what a term means or why something happens.",
  },
  3: {
    label: "Reflective",
    name: "Reasoning yourself",
    short: "Reasoning",
    guide: "Explaining WHY in your own words, using the story's numbers.",
  },
};

// Order of the concept colors, used to make sure a term only moves up
const STATUS_RANK = { grey: 0, yellow: 1, green: 2 };

/*
  Gets the coach's reply to a chat message. Always returns a reply, even if
  the Gemini request fails.

  params:
    module         active module from MODULES
    currentStep    index of the latest visible step
    conceptStatus  { [keyTerm]: "grey" | "yellow" | "green" }
    history        chat messages before this one
    userText       the learner's message
    trigger        "chat" (quiz clicks are handled by quizClickReply)
    mode           "gemini" | "mock" ("gemini" only when the server has a key)
    quizContext    the active quiz (see buildQuizContext in App.jsx), or null
*/
export async function askCoach(params) {
  // Add the numbers from the visible story, the coach uses them for hints
  const enriched = {
    ...params,
    storyNumbers: extractStoryNumbers(params.module.steps.slice(0, params.currentStep + 1)),
  };
  // Only the mock counts "stuck" turns, Gemini sees it in the chat history itself
  const forMock = () => ({ ...enriched, stuckTurns: countStuckTurns(enriched) });

  if (params.mode !== "gemini") {
    await wait(MOCK_DELAY_MS);
    return { ...normalizeResponse(mockRespond(forMock()), enriched), source: "mock" };
  }

  try {
    const { json, usage } = await callGeminiWithRetry(enriched);
    return { ...normalizeResponse(json, enriched), source: "gemini", usage };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[aiCoach] Gemini request failed, using mock fallback: ${message}`);
    return {
      ...normalizeResponse(mockRespond(forMock()), enriched),
      source: "mock-fallback",
      error: message,
      errorKind: error?.kind ?? "other",
    };
  }
}

// --- Reply to a quiz click (no API call) ---

// Different wordings, so the same question doesn't show up after every quiz
const QUIZ_CLICK_QUESTIONS = [
  (option, topic) => `You chose ${option}. What in the story about ${topic} made you pick it? Explain your reasoning in your own words.`,
  (option, topic) => `You picked ${option}. Why does it fit what the story says about ${topic}? Try to use a number or detail from the story.`,
  (option) => `Option ${option}, noted. What makes it a better fit than the other options? Explain it in your own words.`,
];

/*
  Reply when the learner clicks a quiz option: asks them to explain their
  choice. It is made in the app instead of by Gemini. The question is the same
  whether the option is right or wrong, so it can't give the answer away, and
  it saves one API call per quiz.

  params:
    quizContext       the quiz after the click
    previousOptionId  earlier choice if the learner switched, else null
    variant           selects the wording (the quiz's step index)
    conceptStatus     current concept status
*/
export function quizClickReply({ quizContext, previousOptionId, variant = 0, conceptStatus }) {
  const option = quizContext.selectedOptionId;
  const topic = quizContext.relatedTerm ?? "this";
  let chatReply;
  if (previousOptionId && quizContext.isUnlocked) {
    chatReply = `You switched from ${previousOptionId} to ${option}. You can still continue the story; if you like, tell me what changed your mind.`;
  } else if (previousOptionId) {
    chatReply = `You switched from ${previousOptionId} to ${option}. What made you change your mind? Explain your reasoning in your own words.`;
  } else {
    chatReply = QUIZ_CLICK_QUESTIONS[variant % QUIZ_CLICK_QUESTIONS.length](option, topic);
  }

  // The quiz's term becomes yellow (explored) if it was still grey
  const term = quizContext.relatedTerm;
  return {
    chat_reply: chatReply,
    prompt_level: null, // clicks are not rated, only written messages
    prompt_feedback: previousOptionId ? FEEDBACK.quizSwitch : FEEDBACK.quizClick,
    updated_concepts: term && (conceptStatus[term] ?? "grey") === "grey" ? { [term]: "yellow" } : {},
    unlock_continue: false,
    source: "template",
  };
}

// --- Gemini request ---

// Calls Gemini and tries once more if the error is temporary (rate limit, overloaded model)
async function callGeminiWithRetry(params) {
  try {
    return await callGemini(params);
  } catch (error) {
    if (error?.retryAfterMs != null && error.retryAfterMs <= MAX_RETRY_WAIT_MS) {
      console.warn(`[aiCoach] ${error.message}. Retrying once in ${Math.round(error.retryAfterMs / 1000)}s.`);
      await wait(error.retryAfterMs);
      return callGemini(params);
    }
    throw error;
  }
}

// Turns Gemini's retry delay ("12s", "1.5s") into milliseconds
function parseRetryDelay(value) {
  const match = /^([\d.]+)s$/.exec(String(value ?? ""));
  return match ? Math.ceil(Number(match[1]) * 1000) : null;
}

/*
  Works out what kind of error Gemini returned, so the app knows if it should try again:
    429 per-minute limit -> "rate_limit"  (retried after Gemini's suggested delay)
    429 per-day limit    -> "daily_quota" (not retried, resets the next day)
    500 / 503            -> "unavailable" (overloaded model, retried once)
*/
function classifyHttpError(status, errorBody) {
  const message = errorBody?.error?.message ?? "";
  const details = Array.isArray(errorBody?.error?.details) ? errorBody.error.details : [];
  const retryInfo = details.find((detail) => String(detail?.["@type"]).includes("RetryInfo"));
  const quotaIds = details
    .filter((detail) => String(detail?.["@type"]).includes("QuotaFailure"))
    .flatMap((detail) => (detail.violations ?? []).map((violation) => violation.quotaId ?? ""));
  const isDaily = quotaIds.some((id) => /PerDay/i.test(id)) || /per day|daily/i.test(message);

  const error = new Error(`HTTP ${status}${message ? `: ${message}` : ""}`);
  if (status === 429) {
    error.kind = isDaily ? "daily_quota" : "rate_limit";
    if (!isDaily) error.retryAfterMs = parseRetryDelay(retryInfo?.retryDelay) ?? 5000;
  } else if (status === 500 || status === 503) {
    error.kind = "unavailable";
    error.retryAfterMs = 5000;
  } else {
    error.kind = "other";
  }
  return error;
}

// Sends one request to Gemini through our server. Returns the reply as JSON plus the token usage, or throws an error
async function callGemini(params) {
  // Cancels the request if it takes too long
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(COACH_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildSystemInstruction(params) }] },
        contents: buildContents(params),
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: buildResponseSchema(params.module.keyTerms),
          temperature: 0.7,
        },
      }),
    });

    if (!response.ok) {
      let errorBody = null;
      try {
        errorBody = await response.json();
      } catch {
        // The error body was not JSON
      }
      throw classifyHttpError(response.status, errorBody);
    }

    // The reply text can come in several parts, so join them
    const data = await response.json();
    const text = (data?.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("")
      .trim();

    if (!text) {
      const reason = data?.candidates?.[0]?.finishReason ?? data?.promptFeedback?.blockReason ?? "unknown";
      throw new Error(`Empty response from Gemini (reason: ${reason})`);
    }

    // Token usage, saved with the message so it shows up in the exported log
    const meta = data?.usageMetadata;
    const usage = meta
      ? {
          promptTokens: meta.promptTokenCount ?? 0,
          outputTokens: meta.candidatesTokenCount ?? 0,
          thoughtsTokens: meta.thoughtsTokenCount ?? 0,
          totalTokens: meta.totalTokenCount ?? 0,
        }
      : null;

    return { json: parseJson(text), usage };
  } catch (error) {
    // AbortError means our timeout cancelled the request
    if (error?.name === "AbortError") {
      const timeoutError = new Error(`Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`, { cause: error });
      timeoutError.kind = "timeout";
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

// Reads the JSON in Gemini's reply. Removes ```json fences first, in case the model adds them
function parseJson(text) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error("Gemini returned invalid JSON");
  }
}

/*
  The opening slip and line, as short lines for the prompt. They are only on
  screen while the learner reads step 1, or step 2 (step 1 is shown above it).
*/
function describeOpening(module, currentStep) {
  if (!module.opening || currentStep > 1) return [];
  const slip = module.opening.slip.map((item) => `${item.label}: ${item.value}`).join(", ");
  return [
    "## Opening slip on screen",
    `A small receipt "${module.opening.label}" shows: ${slip}.`,
    `On screen, step 1 reads as ${module.steps[0].speaker}'s line: "${module.opening.line}"`,
    "",
  ];
}

// "Fees are listed separately." -> "Fees are listed separately", so the line has no double dots
function trimDot(text) {
  return text.replace(/\.+$/, "");
}

// The bill activity on the step being read, as one short line (only what the learner can see)
function describeActivity(step) {
  const activity = step?.activity;
  if (!activity) return [];
  let content;
  if (activity.type === "flip") {
    content = activity.faces
      .map((face, index) => `${index === 0 ? "Front" : "Back"}: ${face.label} ${face.amount} (${trimDot(face.note)})`)
      .join(". ");
  } else if (activity.type === "range") {
    const { slider } = activity;
    const start = readRange(activity, slider.start);
    const amounts = start.amounts.map((item) => `${item.label} ${item.amount}`).join(", ");
    const min = readRange(activity, slider.min).value;
    const max = readRange(activity, slider.max).value;
    content = `A slider "${slider.label}" from ${min} to ${max}. At ${start.value} it shows: ${amounts}`;
  } else {
    // lines, compare and allocation all have rows
    const rows = activity.rows.map((row) => `${row.label} ${row.amount} (${trimDot(row.note)})`).join("; ");
    const headline = activity.headline ? `${activity.headline}. ` : "";
    const total = activity.total ? `. ${activity.total.label}: ${activity.total.amount}` : "";
    content = `${headline}${rows}${total}`;
  }
  return [
    "## Bill activity under the current step",
    `"${activity.paper}" (${activity.title}): ${trimDot(content)}.`,
    "The learner can explore it. Do not combine its numbers into a quiz answer (Rule 1).",
    "",
  ];
}

/*
  Writes the instructions (system prompt) for Gemini, based on what the learner
  sees right now: the module, the story so far, the opening slip, the bill
  activity, the concept colors and the active quiz. The coaching rules follow
  the three SRL phases (forethought, performance, self-reflection).
*/
function buildSystemInstruction({ module, currentStep, conceptStatus, quizContext, storyNumbers }) {
  // The story as one line per step ("5. Sam: ..."), shorter than sending it as JSON
  const visibleStory = module.steps
    .slice(0, currentStep + 1)
    .map((step, index) =>
      step.type === "quiz"
        ? `${index + 1}. [Quiz] ${step.question} Options: ${step.options.map((option) => `${option.id}) ${option.text}`).join(" ")}`
        : `${index + 1}. ${step.speaker}: ${step.text}`,
    )
    .join("\n");

  const lines = [
    "Your name is Bo. If the learner asks who you are, say you are Bo, their study coach.",
    "You are a Socratic study coach in a financial literacy learning app built on Self-Regulated Learning (SRL).",
    "The learner reads an interactive story (left side of the screen) and talks to you (right side).",
    "Your job is to strengthen the learner's OWN thinking, never to replace it.",
    "",
    "Support all three phases of the SRL cycle:",
    "- Forethought: help the learner set goals and plan (e.g. which terms they want to understand). If they state a goal, connect later replies to it.",
    "- Performance: help them monitor their understanding while they read and answer quizzes (e.g. 'How sure are you?', 'Which part is unclear?').",
    "- Self-Reflection: make them evaluate and explain their own reasoning, especially after a quiz.",
    "",
    "## Rule 1: Anti-substitution (strict)",
    "- Until the learner has explained their own reasoning on a quiz, NEVER say whether their choice is correct or wrong. NEVER reveal which option is correct (its letter or its content) to a learner whose choice is incorrect.",
    "- Exception (see Rule 3): in the turn where you accept their reasoning and their choice is correct, you may briefly confirm that it holds up.",
    "- NEVER give a finished calculation or final answer that the learner is meant to work out. You may quote numbers and sentences that are visible in the story, but do not combine them into the result.",
    "- If the learner asks for the answer or solution (e.g. 'just tell me', 'is it B?', 'what's the total?'), set prompt_level to 1 and reply with a metacognitive nudge that asks them to break the problem down themselves: What is the question really asking? Which information do you already have? What would be a first step?",
    "",
    "## Rule 2: Progressive scaffolding",
    "- ALWAYS start with an open counter-question that invites the learner's own idea before you explain anything (e.g. 'What do you think it means, based on what Sam says?'). Exception: the turn in which you unlock Continue (see Rule 3).",
    "- Use the conversation history to judge how much support the learner needs. The learner is STUCK when, on the current topic, they repeatedly ask for the answer, say they don't know or are confused, repeat the same question, or reply without any real attempt.",
    "- A short message that is a genuine attempt (e.g. '$600', 'B', 'about $20') is NOT being stuck. Respond to the attempt itself, and if it lacks reasoning, ask them to explain why.",
    "- Increase support one small step at a time:",
    "  - Not stuck, or stuck for the first time: an open question only, no hints.",
    "  - Stuck for 2 turns in a row: ONE small partial hint, e.g. point out which numbers in the visible story are relevant. Still no final answer.",
    "  - Stuck for 3 or more turns: a slightly more concrete hint, e.g. the first step or which operation to try. The learner must still do the final step.",
    "- Never jump straight to a full explanation.",
    "",
    "## Rule 3: Mandatory self-reflection on quizzes",
    "- Right after a quiz click, the app itself asks the learner to justify their choice (that coach message is in the history). Your job starts with their reply.",
    "- Only in a LATER turn, once the learner has shown their own reasoning (explains WHY, using the story's numbers or the concept in their own words), set unlock_continue to true. Reflection unlocks the story whether or not the selected option is correct.",
    "- Upgrade the quiz's related term to \"green\" only when BOTH are true: the learner has shown their own reasoning AND their selected option is correct (see 'Is that the correct option?' below).",
    "- When you set unlock_continue to true, CLOSE the quiz clearly so the chat matches the story panel, which now tells the learner they can continue: (1) name in one short sentence what their reasoning did, (2) if their choice is correct, briefly confirm that their choice and reasoning hold up, (3) say they can continue the story, (4) any deeper idea is OPTIONAL: phrase it as something to keep in mind while reading on, never as a question they must answer. Do not end this reply with a question.",
    "- If the selected option is incorrect, keep the related term at most \"yellow\" and, without revealing the answer, suggest (do not demand) that they re-check their choice against the story's numbers. Say they can continue now, or pick another option and explain again.",
    "- Repeating the option text, saying 'I guessed', or asking for the answer is NOT reasoning. A learner message of the form 'I chose X: \"<option text>\"' is the app recording a quiz click, never reasoning.",
    "",
    "## Rule 4: Metacognitive prompt_feedback",
    "- prompt_feedback is MAX 15 words and comments on HOW the learner is learning (their strategy or the quality of their question), not on the topic itself.",
    "- Be concrete: name what they did and suggest one next strategy step. Never use empty praise on its own.",
    "- Good: 'You linked the fee to the total cost; next, estimate the yearly effect.'",
    "- Bad: 'Great job!' or 'Nice question!'",
    "",
    "## Style",
    "- 2–4 short sentences, ending with at most one focused question.",
    "- Refer to the concrete numbers and events of the story the learner can see.",
    "- Plain text only (no Markdown headings or tables). Reply in the same language the learner writes in.",
    "",
    `## Module: ${module.title}`,
    `Key terms: ${JSON.stringify(module.keyTerms)}`,
    "",
    "## Story visible on screen so far (the learner cannot see later steps)",
    visibleStory,
    `The learner is now reading step ${Math.min(currentStep, module.steps.length - 1) + 1} of ${module.steps.length} (the last line above).`,
    "",
    ...describeOpening(module, currentStep),
    ...describeActivity(module.steps[currentStep]),
    `Numbers visible in the story (use them for partial hints): ${storyNumbers.length > 0 ? storyNumbers.join(", ") : "none"}`,
    "",
    "## Current concept status",
    JSON.stringify(conceptStatus),
    "(grey = not explored, yellow = explored/asked about, green = mastered)",
    "",
  ];

  // Extra info when a quiz is on screen
  if (quizContext) {
    lines.push(
      "## Active quiz (blocking the story until the learner reflects)",
      `Question: ${quizContext.question}`,
      `Options: ${quizContext.options.map((option) => `${option.id}) ${option.text}`).join(" | ")}`,
      `Related term: ${quizContext.relatedTerm ?? "none"}`,
    );
    if (quizContext.selectedOptionId) {
      lines.push(
        `The learner selected: ${quizContext.selectedOptionId}) ${quizContext.selectedOptionText}`,
        `Is that the correct option? ${quizContext.isCorrect ? "YES" : "NO"} (hidden from the learner; NEVER reveal it, see Rule 1)`,
      );
    } else {
      lines.push("The learner has not selected an option yet. Encourage them to commit to their own choice first.");
    }
    lines.push(
      quizContext.isUnlocked
        ? "The learner has already reflected on this quiz; Continue is unlocked. Never make it sound as if they must answer you before moving on."
        : "The learner has not yet shown their own reasoning on this quiz; Continue is locked.",
      "",
    );
  }

  // What each field in the reply should contain
  lines.push(
    "## JSON output rules",
    "Respond ONLY with a JSON object with these fields:",
    "- chat_reply: your Socratic reply, following Rules 1–3.",
    "- prompt_level: rate the learner's LATEST message: 1 = Passive (asks for the answer or solution), 2 = Explorative (asks what a concept means or why), 3 = Reflective (applies numbers or concepts, explains or tests their own reasoning).",
    "- prompt_feedback: metacognitive feedback following Rule 4 (max 15 words).",
    "- updated_concepts: ONLY key terms whose status should UPGRADE: grey -> yellow when the learner asks about or explores a term; -> green when the learner explains or applies the term in their own words (for a quiz's related term: only after their own reasoning AND a correct selected option, per Rule 3). Never downgrade. Use {} when nothing changes.",
    quizContext
      ? "- unlock_continue: true ONLY if the learner has selected an option AND has shown their own reasoning about it in an earlier or the current chat message (it does not need to be perfect). Otherwise false."
      : "- unlock_continue: true (no quiz is currently blocking the story).",
  );

  return lines.join("\n");
}

// Turns the chat history into the format Gemini expects. Only the latest messages are sent
function buildContents({ history, userText }) {
  const turns = history
    .filter((message) => message.role === "user" || message.role === "coach")
    .slice(-MAX_HISTORY_MESSAGES)
    .map((message) => ({ role: message.role === "user" ? "user" : "model", text: message.text }));

  turns.push({ role: "user", text: userText });

  // Gemini wants the chat to start with a user message
  if (turns[0].role !== "user") turns.unshift({ role: "user", text: "(The learner opened the module.)" });

  // Gemini also wants the roles to take turns, so merge messages in a row from the same role
  const merged = [];
  for (const turn of turns) {
    const last = merged[merged.length - 1];
    if (last && last.role === turn.role) last.parts[0].text += `\n\n${turn.text}`;
    else merged.push({ role: turn.role, parts: [{ text: turn.text }] });
  }
  return merged;
}

// The JSON format Gemini has to reply in
function buildResponseSchema(keyTerms) {
  // One optional field per key term, e.g. { "APR": "yellow" }
  const conceptProperties = Object.fromEntries(
    keyTerms.map((term) => [term, { type: "STRING", enum: ["yellow", "green"] }]),
  );

  return {
    type: "OBJECT",
    properties: {
      chat_reply: { type: "STRING" },
      // 1-3, checked again in normalizeResponse()
      prompt_level: { type: "INTEGER" },
      prompt_feedback: { type: "STRING" },
      updated_concepts:
        keyTerms.length > 0
          ? { type: "OBJECT", properties: conceptProperties }
          : { type: "OBJECT", nullable: true },
      unlock_continue: { type: "BOOLEAN" },
    },
    required: ["chat_reply", "prompt_level", "prompt_feedback", "updated_concepts", "unlock_continue"],
    propertyOrdering: ["chat_reply", "prompt_level", "prompt_feedback", "updated_concepts", "unlock_continue"],
  };
}

// --- Checking the reply (Gemini and mock) ---

const MAX_FEEDBACK_WORDS = 15;

/*
  Checks a reply from Gemini or the mock and fixes anything that breaks the
  app's rules, in case the model doesn't follow the prompt. For example the
  level is kept between 1 and 3 and a term can only move up, never down.
*/
function normalizeResponse(raw, { module, conceptStatus, quizContext, trigger }) {
  const safe = raw && typeof raw === "object" ? raw : {};

  const chatReply =
    typeof safe.chat_reply === "string" && safe.chat_reply.trim()
      ? safe.chat_reply.trim()
      : "Hmm, I lost my train of thought. Could you tell me a bit more about what you're thinking?";

  // Keep the level between 1 and 3 (2 if it is missing)
  const level = Math.round(Number(safe.prompt_level));
  const promptLevel = Number.isFinite(level) ? Math.min(3, Math.max(1, level)) : 2;

  // Cut the feedback to max 15 words
  const feedbackWords = typeof safe.prompt_feedback === "string" ? safe.prompt_feedback.trim().split(/\s+/) : [];
  const promptFeedback =
    feedbackWords.length > MAX_FEEDBACK_WORDS
      ? `${feedbackWords.slice(0, MAX_FEEDBACK_WORDS).join(" ").replace(/[.,;:!?]+$/, "")}…`
      : feedbackWords.join(" ");

  // Match the terms against keyTerms (ignoring upper/lower case) and keep only upgrades
  const updatedConcepts = {};
  const rawConcepts =
    safe.updated_concepts && typeof safe.updated_concepts === "object" ? safe.updated_concepts : {};
  for (const [rawTerm, rawStatus] of Object.entries(rawConcepts)) {
    const term = module.keyTerms.find((keyTerm) => keyTerm.toLowerCase() === rawTerm.trim().toLowerCase());
    let status = String(rawStatus).toLowerCase();
    if (!term || !(status in STATUS_RANK)) continue;
    // A quiz click alone never gives green, and the quiz's term needs the correct option
    if (trigger === "quiz_click" && status === "green") status = "yellow";
    if (quizContext && term === quizContext.relatedTerm && !quizContext.isCorrect && status === "green") {
      status = "yellow";
    }
    if (STATUS_RANK[status] > STATUS_RANK[conceptStatus[term] ?? "grey"]) updatedConcepts[term] = status;
  }

  // Continue is only locked during a quiz, and a click alone never unlocks it
  const unlockContinue = quizContext ? trigger !== "quiz_click" && safe.unlock_continue === true : true;

  return {
    chat_reply: chatReply,
    prompt_level: promptLevel,
    prompt_feedback: promptFeedback,
    updated_concepts: updatedConcepts,
    unlock_continue: unlockContinue,
  };
}

// --- Keyword checks (used by the mock) ---

// Asking for the answer, e.g. "just tell me" or "is it B?"
const PASSIVE_PATTERN =
  /(just tell me|tell me the answer|give me the answer|what'?s the (right |correct )?answer|which (one|option|letter) is (it|right|correct)|is it [a-d]\b|is [a-d] (right|correct)|answer please|solve it|what'?s the (total|result|solution)|give me the solution|calculate it for me)/i;
// Saying they are stuck, e.g. "I don't know" or "help"
const STUCK_PATTERN =
  /(i don'?t know|dunno|\bidk\b|no idea|not sure|i'?m (stuck|lost|confused)|\bconfused\b|i don'?t (get|understand)|don'?t understand|^\s*help\b|help me|need (a )?hint|give me a hint|^\s*hint\b)/i;
// Asking what something means or why
const EXPLORATIVE_PATTERN = /(what does|what is|what's|mean|meaning|why|how does|how do|explain|difference)/i;
// Signs of own reasoning, e.g. "because", "I think" or a number
const REFLECTIVE_PATTERN =
  /(because|since|so that|which means|that means|i think|i guess|i believe|if .+ then|in other words|\d)/i;

function countWords(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

// True if the message has the learner's own reasoning in it, not just a question
function showsReasoning(text) {
  const words = countWords(text);
  if (PASSIVE_PATTERN.test(text) || STUCK_PATTERN.test(text)) return false;
  return (REFLECTIVE_PATTERN.test(text) && words >= 6) || words >= 12;
}

// Simple check for a quiz explanation: any real sentence counts (4+ words, not a question)
function acceptsQuizReflection(text) {
  const trimmed = text.trim();
  if (PASSIVE_PATTERN.test(trimmed) || STUCK_PATTERN.test(trimmed) || trimmed.endsWith("?")) return false;
  return countWords(trimmed) >= 4;
}

// True if a short reply is still an attempt, e.g. "$600" or "B"
function looksLikeAttempt(text) {
  return /\d/.test(text) || /^\s*(option\s+)?[a-d]([).,!:]|\s|$)/i.test(text);
}

// True if the learner asks for the answer, says "I don't know", or writes almost nothing
function isStuckMessage(text) {
  if (PASSIVE_PATTERN.test(text) || STUCK_PATTERN.test(text)) return true;
  return countWords(text) <= 3 && !showsReasoning(text) && !looksLikeAttempt(text);
}

// The key terms that appear in the text
function termsIn(text, keyTerms) {
  const lowerText = text.toLowerCase();
  return keyTerms.filter((term) => lowerText.includes(term.toLowerCase()));
}

/*
  Counts how many messages in a row (this one included) the learner has been
  stuck on the current step, e.g. asking for the answer or asking about the
  same term again. A quiz answer or a message with reasoning resets it.
  The mock uses this to decide how big a hint to give.
*/
function countStuckTurns({ module, currentStep, history, userText, trigger }) {
  if (trigger === "quiz_click" || showsReasoning(userText)) return 0;

  const currentTerms = termsIn(userText, module.keyTerms);
  const currentIsStuck = isStuckMessage(userText);
  if (!currentIsStuck && currentTerms.length === 0) return 0;

  // Walk backwards through the learner's earlier messages on this step
  let streak = 1;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const message = history[index];
    if (message.role !== "user") continue;
    if (message.meta?.step !== currentStep + 1 || message.meta?.kind === "quiz_answer") break;
    if (showsReasoning(message.text)) break;

    const sameTerm = termsIn(message.text, module.keyTerms).some((term) => currentTerms.includes(term));
    if (isStuckMessage(message.text) || sameTerm || currentIsStuck) streak += 1;
    else break;
  }
  return streak;
}

// Finds amounts, percentages and durations in the visible dialogue (max 8), used for hints
function extractStoryNumbers(visibleSteps) {
  const numbers = [];
  for (const step of visibleSteps) {
    if (step.type !== "dialogue") continue;
    const matches = step.text.match(/\$\d+(?:,\d{3})*(?:\.\d+)?|\d+(?:[.,]\d+)?\s?%|\d+[- ]months?/gi) ?? [];
    for (const match of matches) {
      if (!numbers.includes(match)) numbers.push(match);
    }
  }
  return numbers.slice(0, 8);
}

// --- Mock mode ---

// Feedback lines for the mock: max 15 words, about how the learner learns, not the content
const FEEDBACK = {
  passive: "Asking for the answer skips the thinking. Break the problem into smaller questions.",
  stuck: "Being stuck is normal. Narrowing down the relevant numbers is a smart next step.",
  explorative: "Asking what a term means is a good start. Now guess before checking.",
  reflective: "You tested your own reasoning with story details; that builds real understanding.",
  quizClick: "Committing to an answer is step one. Now justify it to test your understanding.",
  quizSwitch: "Changing your mind is fine; explaining why helps you check your thinking.",
  quizNeedsReasoning: "Say why you chose it, ideally using a number from the story.",
  quizReflected: "You justified your choice in your own words; that's genuine self-reflection.",
  quizRecheck: "You explained your choice; checking it against the story's numbers is a smart next step.",
  quizBeforeChoice: "Reasoning before you choose an option helps you avoid guessing.",
  general: "Name a specific term or number you're unsure about to focus your learning.",
};

// A hint that gets more concrete the longer the learner is stuck, but never gives the answer
function scaffoldHint(stuckTurns, storyNumbers) {
  if (stuckTurns >= 3) {
    return "Let's take it one step at a time: first look at what happens in a single month, then think about how that adds up over the whole period. What do you get for the first step?";
  }
  if (storyNumbers.length > 0) {
    return `Let's narrow it down. These numbers from the story matter: ${storyNumbers.join(", ")}. Which of them do you think is connected to the question, and why?`;
  }
  return "Let's narrow it down. Look back at what Sam said just before this point. Which sentence seems most connected to your question?";
}

// Reply when the learner asks for the answer
const ANTI_SUBSTITUTION_NUDGE =
  "I won't give you the answer or the calculation, because working it out is what makes it stick. Let's break it down: what is the question really asking, and which information from the story do you already have?";

/*
  Rule-based coach used in mock mode and when Gemini fails. It follows the same
  rules as the prompt but uses keyword checks, so it can see if the learner
  gave a reason, but not if the reason is right.
*/
function mockRespond({ module, currentStep, conceptStatus, userText, quizContext, stuckTurns, storyNumbers }) {
  const text = userText.trim();
  const mentionedTerms = termsIn(text, module.keyTerms);
  const visibleSteps = module.steps.slice(0, currentStep + 1);
  const isPassive = PASSIVE_PATTERN.test(text);
  const hasReasoning = showsReasoning(text);
  const isExplorative = !isPassive && (mentionedTerms.length > 0 || EXPLORATIVE_PATTERN.test(text));
  const needsHint = stuckTurns >= 2;

  // A quiz is blocking the story and the learner is chatting about it
  if (quizContext && !quizContext.isUnlocked) {
    // No option picked yet
    if (!quizContext.selectedOptionId) {
      let reply = "What's your own first guess? Pick the option on the left that best matches your thinking, then tell me why.";
      if (isPassive) reply = ANTI_SUBSTITUTION_NUDGE;
      if (needsHint) reply = scaffoldHint(stuckTurns, storyNumbers);
      return {
        chat_reply: reply,
        prompt_level: isPassive ? 1 : hasReasoning ? 3 : 2,
        prompt_feedback: isPassive ? FEEDBACK.passive : needsHint ? FEEDBACK.stuck : FEEDBACK.quizBeforeChoice,
        updated_concepts: termUpgrades(mentionedTerms, conceptStatus, hasReasoning),
        unlock_continue: false,
      };
    }

    if (acceptsQuizReflection(text)) {
      // Any explanation unlocks Continue, but green also needs the correct option
      const updated = termUpgrades(mentionedTerms, conceptStatus, true);
      if (quizContext.relatedTerm) {
        updated[quizContext.relatedTerm] = quizContext.isCorrect ? "green" : "yellow";
      }
      return {
        chat_reply: quizContext.isCorrect
          ? "Thanks for explaining in your own words, and your choice fits what the story says. You can continue the story; as you read on, see whether the next part confirms your thinking."
          : "Thanks for explaining in your own words. You can continue the story now. If you like, re-check first whether your choice fits all the numbers in the story; you can still pick another option and explain again.",
        prompt_level: hasReasoning ? 3 : 2,
        prompt_feedback: quizContext.isCorrect ? FEEDBACK.quizReflected : FEEDBACK.quizRecheck,
        updated_concepts: updated,
        unlock_continue: true,
      };
    }

    // Option picked, but no explanation yet
    let reply = `Tell me why you chose option ${quizContext.selectedOptionId}. One full sentence is enough, for example: "I chose ${quizContext.selectedOptionId} because …"`;
    if (isPassive) reply = ANTI_SUBSTITUTION_NUDGE;
    if (needsHint) reply = scaffoldHint(stuckTurns, storyNumbers);
    return {
      chat_reply: reply,
      prompt_level: isPassive ? 1 : 2,
      prompt_feedback: isPassive ? FEEDBACK.passive : needsHint ? FEEDBACK.stuck : FEEDBACK.quizNeedsReasoning,
      updated_concepts: termUpgrades(mentionedTerms, conceptStatus, false),
      unlock_continue: false,
    };
  }

  // Quiz already unlocked, but the learner switched to the right option and explained it
  if (
    quizContext?.isUnlocked &&
    quizContext.isCorrect &&
    quizContext.relatedTerm &&
    conceptStatus[quizContext.relatedTerm] !== "green" &&
    acceptsQuizReflection(text)
  ) {
    return {
      chat_reply: "Thanks for explaining in your own words, and this choice fits what the story says. You can continue the story whenever you're ready.",
      prompt_level: hasReasoning ? 3 : 2,
      prompt_feedback: FEEDBACK.quizReflected,
      updated_concepts: { ...termUpgrades(mentionedTerms, conceptStatus, true), [quizContext.relatedTerm]: "green" },
      unlock_continue: true,
    };
  }

  // From here on: normal chat, no quiz blocking the story
  if (isPassive) {
    return {
      chat_reply: needsHint ? `${ANTI_SUBSTITUTION_NUDGE} ${scaffoldHint(stuckTurns, storyNumbers)}` : ANTI_SUBSTITUTION_NUDGE,
      prompt_level: 1,
      prompt_feedback: FEEDBACK.passive,
      updated_concepts: {},
      unlock_continue: true,
    };
  }

  if (hasReasoning) {
    // Follow-up question that makes them use the idea in a new way
    const termName = mentionedTerms[0];
    return {
      chat_reply: termName
        ? `You're applying ${termName} to the story in your own words. How would your reasoning change if the numbers were different, for example over a longer period?`
        : "You're reasoning with the story's details. How would you explain this idea to a friend in one sentence?",
      prompt_level: 3,
      prompt_feedback: FEEDBACK.reflective,
      updated_concepts: termUpgrades(mentionedTerms, conceptStatus, true),
      unlock_continue: true,
    };
  }

  // Stuck for a while: give a hint
  if (needsHint) {
    return {
      chat_reply: scaffoldHint(stuckTurns, storyNumbers),
      prompt_level: isExplorative ? 2 : 1,
      prompt_feedback: FEEDBACK.stuck,
      updated_concepts: termUpgrades(mentionedTerms, conceptStatus, false),
      unlock_continue: true,
    };
  }

  if (isExplorative) {
    // Answer with a counter-question instead of explaining the term
    const termName = mentionedTerms[0];
    const stepWithTerm = termName
      ? visibleSteps.find(
          (step) => step.type === "dialogue" && step.text.toLowerCase().includes(termName.toLowerCase()),
        )
      : null;
    let reply;
    if (termName && stepWithTerm) {
      reply = `Before I explain: what do you think ${termName} means, judging from what ${stepWithTerm.speaker} says here? "${stepWithTerm.text}"`;
    } else if (termName) {
      reply = `${termName} hasn't come up in the story yet. What's your first guess about what it could mean? Keep an eye out for it as you continue.`;
    } else {
      reply = "What do you already know about this, and which part of the story could help you figure it out?";
    }
    return {
      chat_reply: reply,
      prompt_level: 2,
      prompt_feedback: FEEDBACK.explorative,
      updated_concepts: termUpgrades(mentionedTerms, conceptStatus, false),
      unlock_continue: true,
    };
  }

  // Anything else: ask an open question about the story
  return {
    chat_reply:
      "What's one thing in Alex and Sam's story so far that surprised you, or that you'd like to understand better?",
    prompt_level: 2,
    prompt_feedback: FEEDBACK.general,
    updated_concepts: {},
    unlock_continue: true,
  };
}

// Mentioned terms go from grey to yellow, and to green when the learner applies them
function termUpgrades(terms, conceptStatus, applied) {
  const updated = {};
  for (const term of terms) {
    const current = conceptStatus[term] ?? "grey";
    if (applied && current !== "grey") updated[term] = "green";
    else if (current === "grey") updated[term] = "yellow";
  }
  return updated;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
