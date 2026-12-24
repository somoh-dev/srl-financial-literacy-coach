import { PROMPT_LEVELS } from "../services/aiCoach.js";

// Colors per level (polish.css sets the level 1 number and the level 1 and 2 verdicts)
const STEP_STYLES = {
  1: { active: "border-rose-400 bg-rose-50", number: "", verdict: "" },
  2: { active: "border-duo-yellow bg-amber-50", number: "bg-duo-yellow", verdict: "" },
  3: { active: "border-duo-green bg-lime-50", number: "bg-duo-green", verdict: "text-duo-green-dark" },
};

// Shown on every level so level 1 isn't read as an example to follow
const VERDICTS = { 1: "Try to avoid", 2: "Good start", 3: "The goal" };

// Example message for a level, using the module's first key term
function exampleFor(level, keyTerms) {
  const term = keyTerms[0] ?? "this term";
  if (level === 1) return "Just tell me the answer.";
  if (level === 2) return `What does ${term} mean here?`;
  return "I chose this because the story's numbers show that…";
}

/*
  Shows the three question levels the coach uses (1 to 3) and highlights the
  level of the learner's latest message.
*/
export default function LearningGuide({ promptLevel, keyTerms }) {
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className="text-xs font-extrabold tracking-wide whitespace-nowrap text-slate-400 uppercase">
          Level up your questions
        </h2>
        <span className="text-xs font-bold whitespace-nowrap text-slate-500">Goal: level 3</span>
      </div>
      <p className="mb-1.5 text-[11px] text-slate-500">The coach rates every message you send.</p>

      <ol className="level-list flex flex-col">
        {[1, 2, 3].map((level) => {
          const isCurrent = level === promptLevel;
          const isIdle = promptLevel == null; // no message rated yet, so nothing is dimmed
          return (
            <li
              // New key for the current level so the animation replays when it changes
              key={isCurrent ? `current-${level}` : level}
              data-level={level}
              data-dimmed={!isCurrent && !isIdle ? "" : undefined}
              className={`level-step transition-colors ${
                isCurrent ? `animate-pop ${STEP_STYLES[level].active}` : "border-transparent"
              }`}
              aria-current={isCurrent ? "step" : undefined}
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span
                  className={`level-number flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] text-white ${STEP_STYLES[level].number}`}
                >
                  {level}
                </span>
                <span className="level-name text-xs">{PROMPT_LEVELS[level].name}</span>
                <span
                  className={`level-verdict ml-auto text-[10px] whitespace-nowrap ${STEP_STYLES[level].verdict}`}
                >
                  {VERDICTS[level]}
                </span>
              </div>
              {isCurrent && (
                <p
                  className={`level-current text-[11px] font-extrabold ${STEP_STYLES[level].verdict}`}
                  title="Based on the latest message you sent to the coach"
                >
                  ▸ You&apos;re currently on this level
                </p>
              )}
              <p className="level-text text-[11px] leading-snug text-slate-600">
                {PROMPT_LEVELS[level].guide}{" "}
                <span className="text-slate-400 italic">Sounds like: &ldquo;{exampleFor(level, keyTerms)}&rdquo;</span>
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
