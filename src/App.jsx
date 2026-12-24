import { useEffect, useRef, useState } from "react";
import { MODULES } from "./data/modules.js";
import { askCoach, fetchCoachStatus, quizClickReply } from "./services/aiCoach.js";
import TopDashboard from "./components/TopDashboard.jsx";
import StoryPanel from "./components/StoryPanel.jsx";
import ChatPanel from "./components/ChatPanel.jsx";
import QuickGuideModal from "./components/QuickGuideModal.jsx";
import { computeLearningProfile } from "./utils/learningProfile.js";

// Order of the concept colors, used to make sure a term only moves up
const STATUS_RANK = { grey: 0, yellow: 1, green: 2 };

// The coach's last message when the learner finishes a module
const COMPLETION_PROMPT =
  "You've reached the end of the story! Take a moment to look back: what's one thing you understand better now than when you started, and which term still feels a bit fuzzy?";

// Set to "seen" once the learner has closed the Quick guide, so it only opens by itself on the first visit
const QUICK_GUIDE_STORAGE_KEY = "money-stories.quick-guide.v1";

// True if the Quick guide was already closed once in this browser
function hasSeenQuickGuide() {
  try {
    return window.localStorage.getItem(QUICK_GUIDE_STORAGE_KEY) === "seen";
  } catch {
    return false;
  }
}

// Notes shown in the chat when Gemini fails and the mock answers instead
const FALLBACK_NOTICES = {
  daily_quota: "Today's free Gemini quota is used up, so the coach is answering in offline mock mode until it resets.",
  rate_limit: "Gemini got too many requests at once, so this reply came from offline mock mode. Wait a few seconds before the next message.",
  unavailable: "Gemini is very busy right now, so this reply came from offline mock mode. Your next message will try Gemini again.",
  other: "The Gemini API is unavailable, so the coach replied in offline mock mode.",
};

// Makes sure two messages created in the same millisecond still get different ids
let messageCounter = 0;

// Creates a chat message. meta holds extra info for the exported log
function createMessage(role, text, meta) {
  messageCounter += 1;
  return {
    id: `msg-${Date.now()}-${messageCounter}`,
    role, // "coach" | "user" | "system"
    text,
    timestamp: new Date().toISOString(),
    ...(meta ? { meta } : {}),
  };
}

// Starting state for a module, created the first time it is opened and when it is reset
function createInitialProgress(module) {
  return {
    currentStep: 0, // furthest step reached
    reviewStep: null, // an earlier step the learner went Back to, null when reading at currentStep
    conceptStatus: Object.fromEntries(module.keyTerms.map((term) => [term, "grey"])),
    messages: [createMessage("coach", module.welcomeMessage, { kind: "welcome" })],
    promptLevel: null,
    promptFeedback: "",
    promptFeedbackLevel: null, // level badge next to the feedback (null after a quiz click)
    promptHistory: [],
    quizAnswers: {}, // { [stepIndex]: optionId }, latest choice per quiz
    quizAttempts: [], // every quiz click, for the exported log
    activityState: {}, // { [stepIndex]: { face, row, value, asked } }, what the bill activities show
    continueUnlocked: false,
    isModuleComplete: false,
    isLoading: false,
    lastMastered: null, // { id, terms }, shows the "mastered!" label in the top bar
    startedAt: new Date().toISOString(),
    completedAt: null,
  };
}

/*
  Where the learner is reading. The furthest step reached (the "frontier")
  never moves back; Back only moves the reading position. On a finished
  module the summary counts as one position after the last step.
*/
function storyCursor(module, progress) {
  const frontier = progress.isModuleComplete ? module.steps.length : progress.currentStep;
  const index = Math.min(progress.reviewStep ?? frontier, frontier);
  return {
    frontier,
    index,
    isReview: index < frontier,
    isSummary: index === module.steps.length,
  };
}

// Info about the quiz on the current step that the coach needs, or null if there is no quiz
function buildQuizContext(module, progress) {
  const step = module.steps[progress.currentStep];
  if (step?.type !== "quiz") return null;
  const selectedOptionId = progress.quizAnswers[progress.currentStep] ?? null;
  const selectedOption = step.options.find((option) => option.id === selectedOptionId);
  return {
    question: step.question,
    options: step.options,
    relatedTerm: step.relatedTerm ?? null,
    selectedOptionId,
    selectedOptionText: selectedOption?.text ?? null,
    isCorrect: selectedOptionId != null && selectedOptionId === step.correctOptionId,
    isUnlocked: progress.continueUnlocked,
  };
}

/*
  Adds a coach reply to a module's progress: the chat message, new concept
  colors, the unlock of Continue and the entry in the log. Returns the new progress.
*/
function applyCoachResponse(progress, module, response, { trigger, userText }) {
  // If Gemini failed, first show a short note about why
  const messages = [...progress.messages];
  if (response.error) {
    messages.push(
      createMessage("system", FALLBACK_NOTICES[response.errorKind] ?? FALLBACK_NOTICES.other, {
        error: response.error,
        errorKind: response.errorKind,
      }),
    );
  }
  messages.push(
    createMessage("coach", response.chat_reply, {
      source: response.source,
      promptLevel: response.prompt_level,
      updatedConcepts: response.updated_concepts,
      unlockContinue: response.unlock_continue,
      ...(response.usage ? { usage: response.usage } : {}),
    }),
  );

  // Concepts only move up: grey -> yellow -> green
  const conceptStatus = { ...progress.conceptStatus };
  const newlyMastered = [];
  for (const [term, status] of Object.entries(response.updated_concepts)) {
    if (STATUS_RANK[status] > STATUS_RANK[conceptStatus[term] ?? "grey"]) {
      conceptStatus[term] = status;
      if (status === "green") newlyMastered.push(term);
    }
  }

  // On a quiz, Continue unlocks only after the learner has picked an option and explained it in the chat
  const isQuizStep = module.steps[progress.currentStep]?.type === "quiz";
  const hasAnswered = progress.quizAnswers[progress.currentStep] != null;
  const continueUnlocked =
    progress.continueUnlocked ||
    (trigger === "chat" && isQuizStep && hasAnswered && response.unlock_continue === true);

  // Only written chat messages change the level, not quiz clicks
  const promptLevel = trigger === "chat" ? response.prompt_level : progress.promptLevel;

  // Show the unlock in the chat as well
  if (continueUnlocked && !progress.continueUnlocked) {
    messages.push(createMessage("system", "✓ You can now continue with the story.", { kind: "continue_unlocked" }));
  }

  return {
    ...progress,
    messages,
    conceptStatus,
    continueUnlocked,
    promptLevel,
    lastMastered: newlyMastered.length > 0 ? { id: Date.now(), terms: newlyMastered } : progress.lastMastered,
    promptFeedback: response.prompt_feedback || progress.promptFeedback,
    // No level badge for feedback on a quiz click
    promptFeedbackLevel: response.prompt_feedback
      ? trigger === "chat"
        ? response.prompt_level
        : null
      : progress.promptFeedbackLevel,
    // One entry per coach reply, used for the learning curve and the log
    promptHistory: [
      ...progress.promptHistory,
      {
        timestamp: new Date().toISOString(),
        step: progress.currentStep + 1,
        trigger,
        userText,
        promptLevel: response.prompt_level,
        promptFeedback: response.prompt_feedback,
        updatedConcepts: response.updated_concepts,
        unlockContinue: response.unlock_continue,
        source: response.source,
      },
    ],
    isLoading: false,
  };
}

/*
  Adds a coach reply that was asked while the learner was looking at an earlier
  step (reviewStep). The reply is judged at that step, so it can never move
  the story forward or unlock the quiz waiting at the furthest step.
*/
function applyCoachReplyAtStoryStep(progress, module, response, turn, reviewStep) {
  if (reviewStep == null) return applyCoachResponse(progress, module, response, turn);
  const viewed = { ...progress, currentStep: reviewStep, continueUnlocked: true };
  const updated = applyCoachResponse(viewed, module, response, turn);
  return { ...updated, currentStep: progress.currentStep, continueUnlocked: progress.continueUnlocked };
}

// Downloads data as a JSON file in the browser
function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/*
  Main component. Holds all shared state and passes it to the left panel
  (dashboard and story) and the right panel (chat).
*/
export default function App() {
  const [activeModuleId, setActiveModuleId] = useState(MODULES[0].id);
  // Progress per module ({ [moduleId]: progress }), kept so switching tabs loses nothing
  const [progressByModule, setProgressByModule] = useState(() => ({
    [MODULES[0].id]: createInitialProgress(MODULES[0]),
  }));
  const [sessionEvents, setSessionEvents] = useState([]);
  const [sessionStartedAt] = useState(() => new Date().toISOString());
  /*
    "gemini" | "mock", toggled in the chat header. Always starts as mock and is
    not saved, so a page reload goes back to mock and no Gemini tokens are spent
    by accident.
  */
  const [preferredAiMode, setPreferredAiMode] = useState("mock");
  // What the server said: is a Gemini key set, and which model. checked is false until it answers
  const [coachStatus, setCoachStatus] = useState({ checked: false, enabled: false, model: null });
  // Gemini is only used when the server has a key, otherwise always mock
  const aiMode = coachStatus.enabled ? preferredAiMode : "mock";
  // Counts resets per module, so a reply that arrives after a reset is ignored
  const resetCounters = useRef({});
  // The Quick guide opens by itself on the first visit. It is kept apart from the lesson and the log
  const [quickGuide, setQuickGuide] = useState(() => ({ open: !hasSeenQuickGuide(), fromLauncher: false }));
  // The chat input, so "Reply to Bo" on a bill activity can move the cursor there
  const chatInputRef = useRef(null);

  // Asks the server once, when the app opens, if Gemini can be used
  useEffect(() => {
    let cancelled = false;
    fetchCoachStatus().then((status) => {
      if (!cancelled) setCoachStatus({ checked: true, ...status });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Values worked out from the state above
  const activeModuleIndex = Math.max(
    0,
    MODULES.findIndex((module) => module.id === activeModuleId),
  );
  const activeModule = MODULES[activeModuleIndex];
  const nextModule = MODULES[activeModuleIndex + 1] ?? null;
  const progress = progressByModule[activeModule.id];
  const activeStep = activeModule.steps[progress.currentStep];
  const isQuizStep = activeStep?.type === "quiz";
  const hasAnsweredQuiz = progress.quizAnswers[progress.currentStep] != null;
  const cursor = storyCursor(activeModule, progress);
  /*
    While looking back, Continue just moves forward again. Otherwise it is
    blocked while waiting for the coach, and on a quiz until it is unlocked.
  */
  const canContinue = cursor.isReview
    ? !progress.isLoading
    : !progress.isModuleComplete &&
      !progress.isLoading &&
      (!isQuizStep || (hasAnsweredQuiz && progress.continueUnlocked));
  // The step the learner is reading (the last step when the summary is showing)
  const viewStep = Math.min(cursor.index, activeModule.steps.length - 1);
  // The progress as seen from that step, used for questions to the coach
  const viewedProgress = cursor.isReview
    ? { ...progress, currentStep: cursor.index, continueUnlocked: true }
    : progress;

  // Updates the progress of one module. updater gets the old progress and returns the new one
  function updateProgress(moduleId, updater) {
    setProgressByModule((previous) => ({ ...previous, [moduleId]: updater(previous[moduleId]) }));
  }

  // Saves an event (e.g. module switch) for the exported log
  function logEvent(type, data = {}) {
    setSessionEvents((previous) => [
      ...previous,
      { type, moduleId: activeModule.id, timestamp: new Date().toISOString(), ...data },
    ]);
  }

  /*
    Sends a chat message (or a question about a term) to the coach. The reply is
    added to the module that sent it, even if the learner switched tabs while waiting.
  */
  async function requestCoach(userText, messageMeta) {
    const module = activeModule;
    if (progress.isLoading) return;

    const userMessage = createMessage("user", userText, messageMeta);
    const resetCounter = resetCounters.current[module.id] ?? 0;
    // Back and Continue are blocked while waiting, so the step being read stays the same until the reply
    const reviewStep = cursor.isReview ? cursor.index : null;

    updateProgress(module.id, (current) => ({
      ...current,
      messages: [...current.messages, userMessage],
      isLoading: true,
    }));

    try {
      const response = await askCoach({
        module,
        currentStep: viewedProgress.currentStep,
        conceptStatus: progress.conceptStatus,
        history: progress.messages,
        userText,
        trigger: "chat",
        quizContext: buildQuizContext(module, viewedProgress),
        mode: aiMode,
      });
      if ((resetCounters.current[module.id] ?? 0) !== resetCounter) return; // module was reset
      updateProgress(module.id, (current) =>
        applyCoachReplyAtStoryStep(current, module, response, { trigger: "chat", userText }, reviewStep),
      );
    } catch (error) {
      console.warn("[App] Coach request failed unexpectedly:", error);
      if ((resetCounters.current[module.id] ?? 0) !== resetCounter) return;
      updateProgress(module.id, (current) => ({
        ...current,
        isLoading: false,
        messages: [...current.messages, createMessage("system", "Something went wrong. Please try again.")],
      }));
    }
  }

  // The learner sent a message in the chat
  function handleSendMessage(text) {
    requestCoach(text, { kind: "chat", step: viewedProgress.currentStep + 1 });
  }

  // The learner clicked a key term (in the story or a badge): ask the coach about it
  function handleTermClick(term) {
    requestCoach(`What does ${term} mean in this context?`, {
      kind: "term_click",
      term,
      step: viewedProgress.currentStep + 1,
    });
  }

  // The learner clicked an option in the active quiz
  function handleQuizAnswer(stepIndex, optionId) {
    const step = activeModule.steps[stepIndex];
    if (progress.isLoading || cursor.isReview || stepIndex !== progress.currentStep || step?.type !== "quiz") return;
    if (progress.quizAnswers[stepIndex] === optionId) return;

    const option = step.options.find((candidate) => candidate.id === optionId);
    if (!option) return;
    const isCorrect = optionId === step.correctOptionId;
    const previousOptionId = progress.quizAnswers[stepIndex] ?? null;
    const userText = `I chose ${option.id}: "${option.text}"`;

    // Save the click, then add the coach's follow-up question (made in the app, no API call)
    updateProgress(activeModule.id, (current) => {
      const withClick = {
        ...current,
        messages: [
          ...current.messages,
          createMessage("user", userText, { kind: "quiz_answer", step: stepIndex + 1, optionId, isCorrect }),
        ],
        quizAnswers: { ...current.quizAnswers, [stepIndex]: optionId },
        quizAttempts: [
          ...current.quizAttempts,
          {
            timestamp: new Date().toISOString(),
            step: stepIndex + 1,
            question: step.question,
            relatedTerm: step.relatedTerm ?? null,
            optionId,
            isCorrect,
          },
        ],
      };
      const response = quizClickReply({
        quizContext: buildQuizContext(activeModule, withClick),
        previousOptionId,
        variant: stepIndex,
        conceptStatus: withClick.conceptStatus,
      });
      return applyCoachResponse(withClick, activeModule, response, { trigger: "quiz_click", userText });
    });
  }

  /*
    The learner used a bill activity on the step they are reading. Bo's question
    about it is added to the chat as a ready-made message (no AI call). It does
    not change the question level, the concepts or the Continue lock.
  */
  function handleInspectEvidence(stepIndex, { action, evidence, question }) {
    const step = activeModule.steps[stepIndex];
    if (stepIndex !== cursor.index || step?.type !== "dialogue" || !step.activity) return;
    if (![action, evidence, question].every((value) => typeof value === "string" && value.trim())) return;
    const stepNumber = stepIndex + 1;
    updateProgress(activeModule.id, (current) => ({
      ...current,
      messages: [
        ...current.messages,
        createMessage("coach", question, {
          kind: "evidence_question",
          source: "template",
          step: stepNumber,
          action,
          evidence,
        }),
      ],
    }));
    logEvent("evidence_inspected", { step: stepNumber, action, evidence, question });
  }

  // Saves what a bill activity shows (side, picked line, slider value) for its step
  function handleActivityChange(stepIndex, patch) {
    updateProgress(activeModule.id, (current) => ({
      ...current,
      activityState: {
        ...current.activityState,
        [stepIndex]: { ...current.activityState[stepIndex], ...patch },
      },
    }));
  }

  // "Reply to Bo" on a bill activity (phones): jump to the chat input
  function handleReplyToCoach() {
    const input = chatInputRef.current;
    if (!input) return;
    input.scrollIntoView({ block: "center" });
    input.focus({ preventScroll: true });
  }

  // Moves the reading position to an earlier or later step (never past the furthest step reached)
  function moveReadingPosition(target) {
    if (progress.isLoading || target < 0 || target > cursor.frontier || target === cursor.index) return;
    updateProgress(activeModule.id, (current) => ({
      ...current,
      reviewStep: target === cursor.frontier ? null : target,
    }));
    logEvent(target < cursor.index ? "story_back" : "story_forward", {
      fromStep: cursor.index + 1,
      toStep: target + 1,
    });
  }

  // Shows the next step, or finishes the module after the last step
  function handleContinue() {
    if (!canContinue) return;
    if (cursor.isReview) {
      moveReadingPosition(cursor.index + 1);
      return;
    }
    const isLastStep = progress.currentStep >= activeModule.steps.length - 1;

    if (isLastStep) {
      updateProgress(activeModule.id, (current) => ({
        ...current,
        isModuleComplete: true,
        completedAt: new Date().toISOString(),
        messages: [...current.messages, createMessage("coach", COMPLETION_PROMPT, { kind: "completion_prompt" })],
      }));
      logEvent("module_complete");
    } else {
      updateProgress(activeModule.id, (current) => ({
        ...current,
        currentStep: current.currentStep + 1,
        continueUnlocked: false,
      }));
      logEvent("continue", { toStep: progress.currentStep + 2 });
    }
  }

  // Switches module tab. A module's progress is created the first time it is opened
  function handleSwitchModule(moduleId) {
    if (moduleId === activeModule.id) return;
    const module = MODULES.find((candidate) => candidate.id === moduleId);
    if (!module) return;
    // Clear the old "mastered!" label so it doesn't show again when coming back
    setProgressByModule((previous) => ({
      ...previous,
      [moduleId]: previous[moduleId]
        ? { ...previous[moduleId], lastMastered: null }
        : createInitialProgress(module),
    }));
    setActiveModuleId(moduleId);
    logEvent("module_switch", { toModuleId: moduleId });
  }

  // Starts the active module over, after asking the learner to confirm
  function handleResetModule() {
    const confirmed = window.confirm(
      `Reset "${activeModule.title}"? Your story progress, concept badges and chat for this module will start over.`,
    );
    if (!confirmed) return;
    resetCounters.current[activeModule.id] = (resetCounters.current[activeModule.id] ?? 0) + 1;
    updateProgress(activeModule.id, () => createInitialProgress(activeModule));
    logEvent("module_reset");
  }

  // Closes the Quick guide and remembers that the learner has seen it
  function handleCloseQuickGuide() {
    try {
      window.localStorage.setItem(QUICK_GUIDE_STORAGE_KEY, "seen");
    } catch {
      // If localStorage is blocked, the guide opens again next visit
    }
    setQuickGuide({ open: false, fromLauncher: false });
  }

  // Switches between mock and Gemini until the page is reloaded
  function handleAiModeChange(mode) {
    if (mode === aiMode || (mode === "gemini" && !coachStatus.enabled)) return;
    setPreferredAiMode(mode);
    logEvent("ai_mode_change", { aiMode: mode });
  }

  // Downloads the whole session (all opened modules) as a JSON file
  function handleExportLog() {
    const exportedAt = new Date().toISOString();
    const log = {
      app: "SRL Financial Literacy Coach",
      exportedAt,
      sessionStartedAt,
      // Mode at export time, each coach message also has its own meta.source
      aiMode,
      model: aiMode === "gemini" ? coachStatus.model : null,
      activeModuleId: activeModule.id,
      modules: MODULES.filter((module) => progressByModule[module.id]).map((module) => {
        const moduleProgress = progressByModule[module.id];
        const profile = computeLearningProfile(moduleProgress.promptHistory);
        return {
          id: module.id,
          title: module.title,
          keyTerms: module.keyTerms,
          stepsTotal: module.steps.length,
          stepsReached: moduleProgress.currentStep + 1,
          isModuleComplete: moduleProgress.isModuleComplete,
          startedAt: moduleProgress.startedAt,
          completedAt: moduleProgress.completedAt,
          conceptStatus: moduleProgress.conceptStatus,
          masteredCount: module.keyTerms.filter((term) => moduleProgress.conceptStatus[term] === "green").length,
          latestPromptLevel: moduleProgress.promptLevel,
          learningProfile: {
            total: profile.total,
            counts: profile.counts,
            dominant: profile.dominant,
            trend: profile.trend,
            journey: profile.journey,
          },
          promptHistory: moduleProgress.promptHistory,
          quizAttempts: moduleProgress.quizAttempts,
          messages: moduleProgress.messages,
        };
      }),
      events: sessionEvents,
    };
    downloadJson(log, `srl-session-log-${exportedAt.replace(/[:.]/g, "-")}.json`);
  }

  return (
    <div className="app-shell grid">
      {/* Left panel: dashboard + story */}
      <main className="flex min-h-0 flex-col">
        <TopDashboard
          modules={MODULES}
          activeModuleId={activeModule.id}
          onSwitchModule={handleSwitchModule}
          keyTerms={activeModule.keyTerms}
          conceptStatus={progress.conceptStatus}
          onTermClick={handleTermClick}
          promptLevel={progress.promptLevel}
          lastMastered={progress.lastMastered}
          onResetModule={handleResetModule}
          onOpenGuide={() => setQuickGuide({ open: true, fromLauncher: true })}
          isBusy={progress.isLoading}
        />
        <StoryPanel
          module={activeModule}
          viewStep={viewStep}
          isReview={cursor.isReview}
          showSummary={cursor.isSummary}
          conceptStatus={progress.conceptStatus}
          promptHistory={progress.promptHistory}
          quizAttempts={progress.quizAttempts}
          quizAnswers={progress.quizAnswers}
          activityState={progress.activityState}
          canContinue={canContinue}
          canGoBack={cursor.index > 0 && !progress.isLoading}
          isBusy={progress.isLoading}
          nextModule={nextModule}
          onTermClick={handleTermClick}
          onQuizAnswer={handleQuizAnswer}
          onContinue={handleContinue}
          onBack={() => moveReadingPosition(cursor.index - 1)}
          onNextModule={() => nextModule && handleSwitchModule(nextModule.id)}
          onResetModule={handleResetModule}
          onActivityChange={handleActivityChange}
          onInspectEvidence={handleInspectEvidence}
          onReplyToCoach={handleReplyToCoach}
        />
      </main>

      {/* Right panel: AI study coach */}
      <aside className="min-h-0">
        <ChatPanel
          messages={progress.messages}
          promptFeedback={progress.promptFeedback}
          promptLevel={progress.promptFeedbackLevel}
          isLoading={progress.isLoading}
          aiMode={aiMode}
          coachStatus={coachStatus}
          onAiModeChange={handleAiModeChange}
          onSend={handleSendMessage}
          onExport={handleExportLog}
          inputRef={chatInputRef}
        />
      </aside>

      {quickGuide.open && <QuickGuideModal fromLauncher={quickGuide.fromLauncher} onClose={handleCloseQuickGuide} />}
    </div>
  );
}
