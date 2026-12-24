import { useEffect, useRef, useState } from "react";
import CharacterAvatar from "./CharacterAvatar.jsx";
import { PROMPT_LEVELS } from "../services/aiCoach.js";
import "./ChatComposer.css";

// Colors of the feedback banner per question level (1 = red, 2 = yellow, 3 = green)
const FEEDBACK_STYLES = {
  1: "border-rose-200 bg-rose-50 text-rose-800",
  2: "border-amber-200 bg-amber-50 text-amber-800",
  3: "border-lime-300 bg-lime-50 text-lime-800",
};

// Three bouncing dots shown while the coach is writing a reply
function TypingIndicator() {
  return (
    <div className="flex animate-fade-in items-end gap-2" aria-live="polite" aria-label="Bo is typing">
      <CharacterAvatar speaker="Bo" size={32} className="coach-avatar" />
      <div className="coach-bubble flex gap-1">
        {[0, 150, 300].map((delay) => (
          <span
            key={delay}
            className="h-2 w-2 animate-bounce rounded-full bg-slate-400"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

// One message in the chat. Coach messages, the learner's messages and system notes look different
function ChatMessage({ message }) {
  // System notes, e.g. "You can now continue with the story"
  if (message.role === "system") {
    const isUnlock = message.meta?.kind === "continue_unlocked";
    return (
      <div className={`animate-fade-in text-center text-xs font-semibold ${isUnlock ? "text-duo-green-dark" : "text-slate-400"}`}>
        <span className={`rounded-full px-3 py-1 ${isUnlock ? "bg-lime-100" : "bg-slate-200/70"}`}>{message.text}</span>
      </div>
    );
  }

  // The learner's own messages, on the right
  if (message.role === "user") {
    const isQuizAnswer = message.meta?.kind === "quiz_answer";
    return (
      <div className="flex animate-fade-in-up justify-end">
        <div className="user-bubble whitespace-pre-wrap text-white">
          {isQuizAnswer && (
            <div className="mb-0.5 text-[10px] font-extrabold tracking-wide text-sky-100 uppercase">Quiz answer</div>
          )}
          {message.text}
        </div>
      </div>
    );
  }

  // Coach messages, on the left
  return (
    <div className="flex animate-fade-in-up items-end gap-2">
      <CharacterAvatar speaker="Bo" size={32} className="coach-avatar" />
      <div className="coach-bubble whitespace-pre-wrap">
        {message.text}
        {message.meta?.source === "mock-fallback" && (
          <div className="mt-1 text-[10px] font-bold text-slate-400 uppercase">Offline reply (mock)</div>
        )}
      </div>
    </div>
  );
}

/*
  Switch between mock replies and Gemini. Gemini can only be picked when the
  server has an API key (coachStatus comes from GET /api/coach).
*/
function AiModeToggle({ aiMode, coachStatus, onChange }) {
  const modelName = coachStatus.model;
  let geminiTitle = `Real AI replies from ${modelName} (uses API quota).`;
  if (!coachStatus.checked) geminiTitle = "Checking if the server has a Gemini API key...";
  else if (!coachStatus.enabled) geminiTitle = "No Gemini API key on the server (set GEMINI_API_KEY).";

  const options = [
    {
      mode: "mock",
      label: "Mock",
      title: "Rule-based test replies. No API calls, no tokens used.",
    },
    {
      mode: "gemini",
      label: modelName ? `Gemini · ${modelName}` : "Gemini",
      title: geminiTitle,
    },
  ];

  return (
    <div className="inline-flex" role="radiogroup" aria-label="AI mode">
      {options.map((option) => {
        const isActive = aiMode === option.mode;
        const isDisabled = option.mode === "gemini" && !coachStatus.enabled;
        return (
          <button
            key={option.mode}
            type="button"
            role="radio"
            aria-checked={isActive}
            disabled={isDisabled}
            title={option.title}
            onClick={() => onChange(option.mode)}
            className={`transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              isActive ? "" : "enabled:hover:bg-white"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/*
  Right panel: the chat with Bo, the study coach, the feedback banner and the
  log export button. inputRef comes from App, so "Reply to Bo" on a bill
  activity can move the cursor to the input field.
*/
export default function ChatPanel({
  messages,
  promptFeedback,
  promptLevel,
  isLoading,
  aiMode,
  coachStatus,
  onAiModeChange,
  onSend,
  onExport,
  inputRef,
}) {
  const [draft, setDraft] = useState("");
  const placeholder = isLoading ? "Coach is thinking…" : "Ask a question or explain your thinking…";
  const scrollRef = useRef(null);
  // True after the learner sent a message, until the reply has arrived
  const returnFocus = useRef(false);

  // Scroll the chat (only the chat, not the whole page) down to the newest message
  useEffect(() => {
    const list = scrollRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length, isLoading]);

  // Put the cursor back in the input field when the reply to the learner's own message has arrived
  useEffect(() => {
    if (isLoading || !returnFocus.current) return;
    returnFocus.current = false;
    inputRef.current?.focus({ preventScroll: true });
  }, [isLoading, inputRef]);

  // Send the message and clear the input field
  function handleSubmit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || isLoading) return;
    returnFocus.current = true;
    onSend(text);
    setDraft("");
  }

  function handleDraftKeyDown(event) {
    if (event.key !== "Enter" || event.shiftKey) return;
    // IMEs use Enter to accept a candidate. Safari also reports keyCode 229 here.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat) event.currentTarget.form.requestSubmit();
  }

  return (
    <section className="coach-panel flex h-full min-h-0 flex-col bg-slate-50" aria-label="Bo · Study Coach">
      {/* Header */}
      <header className="flex shrink-0 items-center">
        <CharacterAvatar speaker="Bo" size={40} className="coach-avatar" />
        <div className="flex-1">
          <h1>Bo · Study Coach</h1>
          <AiModeToggle aiMode={aiMode} coachStatus={coachStatus} onChange={onAiModeChange} />
        </div>
        <button
          type="button"
          onClick={onExport}
          className="text-xs transition-colors active:translate-y-0.5"
        >
          ⬇ Export Log (JSON)
        </button>
      </header>

      {/* Prompt feedback banner */}
      {promptFeedback && (
        <div
          key={promptFeedback}
          className={`mt-3 flex shrink-0 animate-fade-in gap-2 px-3 py-2 text-sm font-semibold ${
            // Neutral color when the feedback has no level (after a quiz click)
            FEEDBACK_STYLES[promptLevel] ?? "border-sky-200 bg-sky-50 text-sky-800"
          }`}
          role="status"
        >
          <span aria-hidden="true">💡</span>
          <span className="flex-1">{promptFeedback}</span>
          {promptLevel && (
            <span className="shrink-0 self-start rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-extrabold uppercase">
              {PROMPT_LEVELS[promptLevel].short}
            </span>
          )}
        </div>
      )}

      {/* Messages */}
      <div ref={scrollRef} className="chat-scroll min-h-0 flex-1 overflow-y-auto">
        <div
          className="chat-log flex flex-col"
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          aria-label="Conversation with Bo"
        >
          {messages.map((message) => (
            <ChatMessage key={message.id} message={message} />
          ))}
          {isLoading && <TypingIndicator />}
        </div>
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex shrink-0 gap-2">
        <div className="coach-draft">
          {/* This hidden copy wraps at the same width, including a final empty line. */}
          <span className="coach-draft-size" aria-hidden="true">{draft || placeholder}{" "}</span>
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleDraftKeyDown}
            placeholder={placeholder}
            disabled={isLoading}
            className="coach-draft-input transition-colors disabled:opacity-60"
            aria-label="Message to the coach"
            title="Enter to send, Shift+Enter for a new line"
          />
        </div>
        <button
          type="submit"
          disabled={isLoading || !draft.trim()}
          className="flex self-end items-center justify-center text-sm transition-all disabled:cursor-not-allowed"
        >
          {isLoading ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400 border-t-transparent" aria-label="Loading" />
          ) : (
            "Send"
          )}
        </button>
      </form>
    </section>
  );
}
