import { useEffect, useMemo, useRef, useState } from "react";
import CharacterAvatar from "./CharacterAvatar.jsx";
import LearningCurve from "./LearningCurve.jsx";
import BillActivity from "./BillActivity.jsx";
import { computeLearningProfile } from "../utils/learningProfile.js";

// Background color of a key term in the story, per concept status (the rest is in focus.css)
const TERM_STYLES = {
  grey: "",
  yellow: "bg-amber-50",
  green: "bg-lime-50",
};

// Escapes characters that mean something special in a regex, e.g. "." or "?"
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// One regex that finds any key term as a whole word, ignoring upper/lower case
function buildTermRegex(keyTerms) {
  if (keyTerms.length === 0) return null;
  // Longest terms first, so a long term is found before a shorter term inside it
  const pattern = [...keyTerms]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join("|");
  return new RegExp(`(?<![\\w])(${pattern})(?![\\w])`, "gi");
}

// Dialogue text where every key term is a clickable button
function HighlightedText({ text, termRegex, keyTerms, conceptStatus, onTermClick, disabled }) {
  if (!termRegex) return text;

  // Because the regex has a group, split() gives [text, term, text, term, ...]
  return text.split(termRegex).map((part, index) => {
    if (index % 2 === 0) return part;
    const term = keyTerms.find((keyTerm) => keyTerm.toLowerCase() === part.toLowerCase()) ?? part;
    const status = conceptStatus[term] ?? "grey";
    return (
      <button
        key={index}
        type="button"
        onClick={() => onTermClick(term)}
        disabled={disabled}
        title={`Ask the coach: what does "${term}" mean here?`}
        className={`story-term rounded transition-colors disabled:cursor-wait ${TERM_STYLES[status]}`}
      >
        {part}
      </button>
    );
  });
}

/*
  Attributes that place a step in the focus view (see focus.css): the step
  being read is "current", the dialogue line just before it is the "pair",
  and the rest are "previous" steps that only show under "Story so far".
*/
function rowAttributes({ moduleId, index, role, hidden }) {
  return {
    id: `focus-${moduleId}-step-${index + 1}`,
    // The current step can get the focus after Back or Continue
    tabIndex: role === "current" ? -1 : undefined,
    hidden,
    "data-focus-current": role === "current" ? "" : undefined,
    "data-focus-previous": role !== "current" ? "" : undefined,
    "data-focus-pair": role === "pair" ? "" : undefined,
  };
}

// One dialogue step: the speaker's avatar and name, and what they say
function DialogueRow({ step, rowProps, children, extra }) {
  return (
    <div {...rowProps} className="story-row">
      <div className="story-speaker flex">
        <CharacterAvatar speaker={step.speaker} size={52} />
        <span className="story-speaker-name">{step.speaker}</span>
      </div>
      {children}
      {extra}
    </div>
  );
}

// Speech bubble of a dialogue step
function DialogueBubble({ children }) {
  return <div className="story-bubble relative">{children}</div>;
}

/*
  Quiz card with the question and the options. It never shows if an answer is
  right or wrong. What to do next is shown in the footer under the story.
*/
function QuizCard({ step, stepIndex, isActive, selectedOptionId, isBusy, onQuizAnswer, rowProps }) {
  return (
    <div
      {...rowProps}
      className={`quiz-card animate-fade-in-up ${isActive ? "" : "opacity-80"}`}
    >
      <div className="quiz-label mb-1 text-xs uppercase">
        Quick check{step.relatedTerm ? ` · ${step.relatedTerm}` : ""}
      </div>
      <p className="quiz-question mb-3" tabIndex={-1}>
        {step.question}
      </p>
      <div className="flex flex-col gap-2">
        {step.options.map((option) => {
          const isSelected = option.id === selectedOptionId;
          return (
            <button
              key={option.id}
              type="button"
              disabled={!isActive || isBusy}
              onClick={() => onQuizAnswer(stepIndex, option.id)}
              aria-pressed={isSelected}
              className={`quiz-option flex gap-3 text-left transition-all ${
                isActive && !isBusy ? "cursor-pointer active:translate-y-0.5" : ""
              }`}
            >
              <span className="quiz-letter flex shrink-0 items-center justify-center text-xs">{option.id}</span>
              <span className="quiz-option-text">{option.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Counts the quizzes where the learner's first choice was correct
function countFirstTryCorrect(module, quizAttempts) {
  let quizCount = 0;
  let firstTryCorrect = 0;
  module.steps.forEach((step, index) => {
    if (step.type !== "quiz") return;
    quizCount += 1;
    const firstAttempt = quizAttempts.find((attempt) => attempt.step === index + 1);
    if (firstAttempt?.isCorrect) firstTryCorrect += 1;
  });
  return { quizCount, firstTryCorrect };
}

// A number with a label, used in the module summary
function SummaryStat({ value, label }) {
  return (
    <div className="flex-1 rounded-xl bg-white px-3 py-2">
      <div className="text-lg font-extrabold">{value}</div>
      <div className="text-[11px] font-bold text-slate-400 uppercase">{label}</div>
    </div>
  );
}

// Summary at the end of a module: mastered terms, quiz results and the learning curve
function CompletionBanner({ module, conceptStatus, promptHistory, quizAttempts, nextModule, onNextModule, onResetModule }) {
  const mastered = module.keyTerms.filter((term) => conceptStatus[term] === "green");
  const notMastered = module.keyTerms.filter((term) => conceptStatus[term] !== "green");
  const profile = computeLearningProfile(promptHistory);
  const { quizCount, firstTryCorrect } = countFirstTryCorrect(module, quizAttempts);

  return (
    <div
      className="completion-banner animate-pop p-5 text-center"
      data-focus-current=""
    >
      <div className="text-3xl" aria-hidden="true">
        🎉
      </div>
      <h3 className="mt-1 text-xl font-extrabold text-duo-green-dark" tabIndex={-1}>
        Module Complete!
      </h3>
      <p className="mt-1 text-sm font-semibold text-slate-600">You finished &ldquo;{module.title}&rdquo;.</p>

      <div className="mt-4 flex gap-2 text-left">
        <SummaryStat value={`${mastered.length} / ${module.keyTerms.length}`} label="Terms mastered" />
        <SummaryStat value={`${firstTryCorrect} / ${quizCount}`} label="Quizzes right first try" />
        <SummaryStat value={profile.total} label="Messages to coach" />
      </div>

      <div className="mt-3 rounded-xl bg-white p-3 text-left">
        <h4 className="mb-2 text-xs font-extrabold tracking-wide text-slate-400 uppercase">What you learned</h4>
        <div className="flex flex-wrap gap-1.5">
          {module.keyTerms.map((term) => (
            <span
              key={term}
              className={`rounded-full border-2 px-2.5 py-0.5 text-xs font-bold ${
                conceptStatus[term] === "green"
                  ? "border-duo-green bg-lime-50 text-duo-green-dark"
                  : "border-amber-300 bg-amber-50 text-amber-700"
              }`}
            >
              {conceptStatus[term] === "green" ? "✓" : "◐"} {term}
            </span>
          ))}
        </div>
        {notMastered.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            Still to master: <span className="font-bold">{notMastered.join(", ")}</span>. Try explaining them to the
            coach in your own words.
          </p>
        )}
      </div>

      <div className="mt-3 rounded-xl bg-white p-3 text-left">
        <h4 className="mb-2 text-xs font-extrabold tracking-wide text-slate-400 uppercase">How you learned</h4>
        <LearningCurve profile={profile} />
        <p className="mt-2 text-sm font-semibold text-slate-600">{profile.journey}</p>
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={onResetModule}
          className="rounded-xl border-2 border-b-4 border-slate-200 bg-white px-4 py-2 text-sm font-extrabold text-slate-500 hover:bg-slate-50"
        >
          ↺ Restart module
        </button>
        {nextModule && (
          <button
            type="button"
            onClick={onNextModule}
            className="rounded-xl border-2 border-b-4 border-duo-green-dark bg-duo-green px-4 py-2 text-sm font-extrabold text-white hover:brightness-105"
          >
            Next: {nextModule.title} →
          </button>
        )}
      </div>
    </div>
  );
}

// The short instruction in the footer, next to Back and Continue
function footerNote({ scene, isReview, hasAnswered, canContinue, hasTerm }) {
  if (scene === "quiz") {
    if (isReview) return "Your saved answer.";
    if (!hasAnswered) return "Choose an answer.";
    if (!canContinue) return "Explain your choice to the coach.";
    return "Reflection done. Continue when you're ready.";
  }
  if (scene === "dialogue" && hasTerm) return "Select a term to ask the coach.";
  return "";
}

/*
  Left panel story, one step at a time: a heading with the step number, the
  step being read (plus the dialogue line just before it) and a footer with
  Back and Continue. Earlier steps open under "Story so far".

  viewStep is the step being read. It is the furthest step reached, or an
  earlier one while the learner looks back (isReview). Earlier quizzes can
  only be looked at then. showSummary shows the "Module Complete!" summary.
*/
export default function StoryPanel({
  module,
  viewStep,
  isReview,
  showSummary,
  conceptStatus,
  promptHistory,
  quizAttempts,
  quizAnswers,
  activityState,
  canContinue,
  canGoBack,
  isBusy,
  nextModule,
  onTermClick,
  onQuizAnswer,
  onContinue,
  onBack,
  onNextModule,
  onResetModule,
  onActivityChange,
  onInspectEvidence,
  onReplyToCoach,
}) {
  const scrollRef = useRef(null);
  const feedRef = useRef(null);
  // Set when the learner clicks Back or Continue, so the focus follows to the new step
  const focusNewStep = useRef(false);
  // The scene for which "Story so far" is open. Moving to another step closes it
  const [historyOpenFor, setHistoryOpenFor] = useState(null);

  const steps = module.steps;
  const termRegex = useMemo(() => buildTermRegex(module.keyTerms), [module.keyTerms]);

  const visibleSteps = steps.slice(0, viewStep + 1);
  const viewedStep = steps[viewStep];
  const scene = showSummary ? "complete" : viewedStep?.type === "quiz" ? "quiz" : "dialogue";
  const sceneKey = `${module.id}-${viewStep}-${scene}`;
  const showHistory = historyOpenFor === sceneKey;

  // The dialogue line just before the current one stays visible as the other half of the conversation
  const pairIndex = scene === "dialogue" && steps[viewStep - 1]?.type === "dialogue" ? viewStep - 1 : null;
  const currentIndex = showSummary ? null : viewStep;
  const earlierIndexes = visibleSteps.map((_, index) => index).filter((index) => index !== currentIndex && index !== pairIndex);

  // On the first step the purchase slip and the short opening line replace the first line of the story
  const opening = module.opening ?? null;
  const isOpening = Boolean(opening) && scene === "dialogue" && viewStep === 0;
  const useOpeningLine = isOpening || (Boolean(opening) && pairIndex === 0 && !showHistory);
  const activity = scene === "dialogue" ? viewedStep?.activity : null;

  const currentText = isOpening ? opening.line : scene === "dialogue" ? viewedStep.text : "";
  const hasTerm = Boolean(termRegex) && currentText.split(termRegex).length > 1;
  const note = footerNote({
    scene,
    isReview,
    hasAnswered: quizAnswers[viewStep] != null,
    canContinue,
    hasTerm,
  });
  const isLastStep = viewStep >= steps.length - 1;
  let continueLabel = "Continue";
  if (isLastStep) continueLabel = isReview ? "View summary" : "Finish module";

  // A new step starts at the top of the story. On phones the page scrolls, so bring the heading into view
  useEffect(() => {
    const story = scrollRef.current;
    if (!story) return;
    story.scrollTop = 0;
    const heading = story.querySelector(".focus-heading");
    if (
      heading &&
      !document.querySelector("dialog[open]") &&
      window.matchMedia("(max-width: 767px)").matches &&
      heading.getBoundingClientRect().bottom < 0
    ) {
      heading.scrollIntoView({ block: "start" });
    }
  }, [module.id, viewStep, showSummary]);

  // After Back or Continue, put the keyboard focus on the new material (never after a coach reply)
  useEffect(() => {
    if (!focusNewStep.current) return;
    focusNewStep.current = false;
    const feed = feedRef.current;
    const entry =
      scene === "complete"
        ? feed?.querySelector(".completion-banner h3")
        : scene === "quiz"
          ? feed?.querySelector("[data-focus-current] .quiz-question")
          : feed?.querySelector("[data-focus-current]");
    entry?.focus({ preventScroll: true });
  }, [sceneKey, scene]);

  // Back and Continue in the footer, the focus follows to the new step
  function handleBack() {
    focusNewStep.current = true;
    onBack();
  }

  function handleContinue() {
    focusNewStep.current = true;
    onContinue();
  }

  // Escape closes "Story so far" and puts the focus back on its button
  function handleKeyDown(event) {
    if (event.key !== "Escape" || !showHistory) return;
    setHistoryOpenFor(null);
    feedRef.current?.querySelector(".focus-history-toggle")?.focus({ preventScroll: true });
    event.preventDefault();
  }

  // The current step, its pair line, or an earlier step that only shows with "Story so far"
  function roleOf(index) {
    if (index === currentIndex) return "current";
    if (index === pairIndex) return "pair";
    return "previous";
  }

  return (
    <div
      className="story-panel flex min-h-0 flex-1 flex-col"
      data-scene={scene}
      data-art={module.art}
      data-opening={String(isOpening)}
      data-bill-step={activity ? "" : undefined}
    >
      {/* Scrollable story feed */}
      <div ref={scrollRef} className="story-scroll flex-1 overflow-y-auto">
        <div
          ref={feedRef}
          className="focus-feed flex flex-col"
          data-focus-history-open={String(showHistory)}
          onKeyDown={handleKeyDown}
        >
          <div className="focus-heading">
            <div className="focus-heading-copy">
              <p className="focus-progress">
                Step {Math.min(viewStep + 1, steps.length)} of {steps.length}
              </p>
              <h2 id="story-title" className="focus-title" tabIndex={-1}>
                {module.storyTitle ?? module.title}
              </h2>
            </div>
            <span className="focus-art" aria-hidden="true" />
          </div>

          {isOpening && (
            <dl className="focus-slip" aria-label={opening.label}>
              {opening.slip.map((item) => (
                <div key={item.label} className="focus-slip-item">
                  <dt className="focus-slip-label">{item.label}</dt>
                  <dd className="focus-slip-value">{item.value}</dd>
                </div>
              ))}
            </dl>
          )}

          <button
            type="button"
            className="focus-history-toggle"
            hidden={earlierIndexes.length === 0}
            aria-expanded={showHistory}
            aria-controls={
              earlierIndexes.map((index) => `focus-${module.id}-step-${index + 1}`).join(" ") ||
              `focus-${module.id}-step-${viewStep + 1}`
            }
            onClick={() => setHistoryOpenFor(showHistory ? null : sceneKey)}
          >
            {showHistory ? "Hide earlier steps" : "Story so far"}
          </button>

          {visibleSteps.map((step, index) => {
            const role = roleOf(index);
            const rowProps = rowAttributes({
              moduleId: module.id,
              index,
              role,
              hidden: role === "previous" && !showHistory,
            });

            if (step.type === "quiz") {
              return (
                <QuizCard
                  key={`${module.id}-${index}`}
                  step={step}
                  stepIndex={index}
                  isActive={role === "current" && !isReview}
                  selectedOptionId={quizAnswers[index]}
                  isBusy={isBusy}
                  onQuizAnswer={onQuizAnswer}
                  rowProps={rowProps}
                />
              );
            }

            const showActivity = role === "current" && activity;
            return (
              <DialogueRow
                key={`${module.id}-${index}`}
                step={step}
                rowProps={rowProps}
                extra={
                  showActivity && (
                    <BillActivity
                      key={`${module.id}-${index}`}
                      activity={activity}
                      state={activityState[index] ?? {}}
                      onStateChange={(patch) => onActivityChange(index, patch)}
                      onInspect={(finding) => onInspectEvidence(index, finding)}
                      onReply={onReplyToCoach}
                    />
                  )
                }
              >
                {index === 0 && useOpeningLine ? (
                  <p className="focus-opening-line">
                    <HighlightedText
                      text={opening.line}
                      termRegex={termRegex}
                      keyTerms={module.keyTerms}
                      conceptStatus={conceptStatus}
                      onTermClick={onTermClick}
                      disabled={isBusy}
                    />
                  </p>
                ) : (
                  <DialogueBubble>
                    <HighlightedText
                      text={step.text}
                      termRegex={termRegex}
                      keyTerms={module.keyTerms}
                      conceptStatus={conceptStatus}
                      onTermClick={onTermClick}
                      disabled={isBusy}
                    />
                  </DialogueBubble>
                )}
              </DialogueRow>
            );
          })}

          {showSummary && (
            <CompletionBanner
              module={module}
              conceptStatus={conceptStatus}
              promptHistory={promptHistory}
              quizAttempts={quizAttempts}
              nextModule={nextModule}
              onNextModule={onNextModule}
              onResetModule={onResetModule}
            />
          )}
        </div>
      </div>

      {/* Bottom action bar: Back, what to do now, and Continue (not on the summary) */}
      <div className="story-footer shrink-0">
        <div className="flex items-center gap-4">
          <button type="button" className="story-back" onClick={handleBack} disabled={!canGoBack}>
            Back
          </button>
          {!showSummary && (
            <>
              <span className="focus-footer-note" role="status">
                {note}
              </span>
              <button
                type="button"
                onClick={handleContinue}
                disabled={!canContinue}
                className="story-continue transition-all enabled:hover:brightness-105 enabled:active:translate-y-0.5 disabled:cursor-not-allowed"
              >
                {continueLabel}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
