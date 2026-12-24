import { useState } from "react";
import LearningGuide from "./LearningGuide.jsx";

// Colors of a term badge, per concept status (polish.css styles the grey ones)
const BADGE_STYLES = {
  grey: "",
  yellow: "bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100",
  green: "bg-lime-50 text-duo-green-dark border-duo-green hover:bg-lime-100",
};

// Icon and tooltip of a term badge
const BADGE_ICONS = { grey: "○", yellow: "◐", green: "✓" };

const STATUS_LABELS = {
  grey: "Not explored yet",
  yellow: "Explored",
  green: "Mastered",
};

// The two panels that can be opened from the tool row
const PANELS = [
  { name: "concepts", label: "Concepts" },
  { name: "guide", label: "Question guide" },
];

/*
  Top of the left panel: module tabs, Reset module and a row of tools. The
  concept badges and the question level guide are folded away and open from
  that row (one at a time), so the story gets most of the space.
*/
export default function TopDashboard({
  modules,
  activeModuleId,
  onSwitchModule,
  keyTerms,
  conceptStatus,
  onTermClick,
  promptLevel,
  lastMastered,
  onResetModule,
  onOpenGuide,
  isBusy,
}) {
  // "concepts" | "guide" | null
  const [openPanel, setOpenPanel] = useState(null);
  const masteredCount = keyTerms.filter((term) => conceptStatus[term] === "green").length;
  const exploredCount = keyTerms.filter((term) => conceptStatus[term] === "yellow").length;
  // Width of each part of the progress bar, in percent
  const percent = (count) => (keyTerms.length > 0 ? (count / keyTerms.length) * 100 : 0);

  // Escape closes the open panel and puts the focus back on its button
  function handleKeyDown(event) {
    if (event.key !== "Escape" || !openPanel) return;
    if (!event.target.closest(".lesson-panels, .focus-tools")) return;
    const toggle = document.getElementById(`focus-${openPanel}-toggle`);
    setOpenPanel(null);
    toggle?.focus({ preventScroll: true });
    event.preventDefault();
  }

  return (
    <header
      className="lesson-header shrink-0"
      onKeyDown={handleKeyDown}
    >
      {/* Module tabs */}
      <div className="lesson-header-row flex">
        <nav className="flex flex-1" aria-label="Modules">
          {modules.map((module) => {
            const isActive = module.id === activeModuleId;
            return (
              <button
                key={module.id}
                type="button"
                onClick={() => onSwitchModule(module.id)}
                aria-current={isActive ? "page" : undefined}
                className="shrink-0 text-sm whitespace-nowrap transition-colors"
              >
                {module.title}
              </button>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={onResetModule}
          title="Restart this module from the beginning"
          className="reset-button shrink-0 text-xs transition-colors"
        >
          ↺ Reset module
        </button>
      </div>

      {/* Tool row: open the concepts or the question guide, or start the Quick guide */}
      <div className="focus-tools" role="group" aria-label="Lesson tools">
        {PANELS.map((panel) => (
          <button
            key={panel.name}
            type="button"
            id={`focus-${panel.name}-toggle`}
            className="focus-toggle"
            aria-expanded={openPanel === panel.name}
            aria-controls={`focus-${panel.name}-panel`}
            aria-label={
              panel.name === "concepts" ? `Concepts, ${masteredCount} of ${keyTerms.length} mastered` : undefined
            }
            onClick={() => setOpenPanel((current) => (current === panel.name ? null : panel.name))}
          >
            {panel.label}
            {panel.name === "concepts" && (
              <span className="focus-count">
                {masteredCount}/{keyTerms.length}
              </span>
            )}
          </button>
        ))}
        {/* Shown briefly when a term becomes mastered (fades out via CSS), also while the panel is closed */}
        {lastMastered && (
          <span
            key={lastMastered.id}
            className="animate-flash rounded-full bg-duo-green px-2.5 py-0.5 text-[11px] font-extrabold text-white"
            role="status"
          >
            ✓ {lastMastered.terms.join(", ")} mastered!
          </span>
        )}
        <button id="bo-guide-open" type="button" aria-haspopup="dialog" onClick={onOpenGuide}>
          Quick guide
        </button>
      </div>

      <div className="lesson-panels grid" hidden={openPanel === null}>
        {/* Concept mastery: progress bar and clickable term badges */}
        <section
          id="focus-concepts-panel"
          aria-label="What you've learned"
          className="concepts-panel"
          hidden={openPanel !== "concepts"}
        >
          <h2 className="text-xs font-extrabold tracking-wide whitespace-nowrap text-slate-400 uppercase">
            What you&apos;ve learned
          </h2>
          <p className="concepts-count mt-1">
            {masteredCount} of {keyTerms.length} terms mastered
          </p>
          <div
            className="mt-1.5 flex w-full overflow-hidden rounded-full"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={keyTerms.length}
            aria-valuenow={masteredCount}
            aria-label={`${masteredCount} of ${keyTerms.length} terms mastered, ${exploredCount} explored`}
          >
            <div className="bg-duo-green transition-all duration-700" style={{ width: `${percent(masteredCount)}%` }} />
            <div
              className="progress-explored transition-all duration-700"
              style={{ width: `${percent(exploredCount)}%` }}
            />
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {keyTerms.map((term) => {
              const status = conceptStatus[term] ?? "grey";
              return (
                // Status is part of the key so the animation replays on upgrade
                <button
                  key={`${term}-${status}`}
                  type="button"
                  onClick={() => onTermClick(term)}
                  disabled={isBusy}
                  data-status={status}
                  title={`${STATUS_LABELS[status]}. Click to ask the coach about "${term}".`}
                  className={`term-badge animate-pop rounded-full px-2.5 py-0.5 transition-colors disabled:cursor-wait ${BADGE_STYLES[status]}`}
                >
                  <span aria-hidden="true" className="mr-1">
                    {BADGE_ICONS[status]}
                  </span>
                  {term}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-slate-400">○ new · ◐ explored · ✓ mastered. Click a term to ask the coach.</p>
        </section>

        {/* Question levels */}
        <section
          id="focus-guide-panel"
          aria-label="Level up your questions"
          className="guide-panel"
          hidden={openPanel !== "guide"}
        >
          <LearningGuide promptLevel={promptLevel} keyTerms={keyTerms} />
        </section>
      </div>
    </header>
  );
}
