import { useEffect, useRef, useState } from "react";
import { readRange } from "../utils/activityText.js";

/*
  A bill or document the learner can play with on a dialogue step (the
  "activity" of a step in modules.js). Using it calls onInspect with what the
  learner found and the coach's question about it. The app turns that into a
  chat message without calling the AI.

  Which side is up, which line is picked and where the slider is are kept in
  App (state, onStateChange), so they stay the same after Back, after
  switching tabs, and are cleared by Reset module.

  params:
    activity       the step's activity from modules.js
    state          { face, row, value, asked } saved for this step
    onStateChange  called with the fields that changed
    onInspect      called with { action, evidence, question }
    onReply        moves the cursor to the chat input ("Reply to Bo", phones only)
*/
export default function BillActivity({ activity, state, onStateChange, onInspect, onReply }) {
  // Only after a real flip, so the turn animation doesn't play when coming back to the step
  const [hasTurned, setHasTurned] = useState(false);

  // The learner used the activity: show "Reply to Bo" and send the finding to the coach
  function report(finding) {
    onStateChange({ asked: true });
    onInspect(finding);
  }

  // Turns the card over and asks Bo's question about the side that is now up
  function flip() {
    const face = state.face ? 0 : 1;
    setHasTurned(true);
    onStateChange({ face });
    const { action, evidence, question } = activity.faces[face];
    report({ action, evidence, question });
  }

  return (
    <section className="bill-activity" aria-label={activity.title}>
      <h3 className="bill-task">{activity.title}</h3>
      <div
        className="bill-paper"
        data-kind={activity.type}
        data-face={activity.type === "flip" ? (state.face ? "back" : "front") : undefined}
        data-turned={hasTurned ? "" : undefined}
      >
        <div className="bill-mast">
          <span className="bill-mast-label">{activity.paper}</span>
          <span className="bill-stamp">{activity.tag}</span>
        </div>
        {activity.type === "flip" && <FlipCard activity={activity} face={state.face ?? 0} onFlip={flip} />}
        {activity.type === "range" && (
          <RangeSlider activity={activity} value={state.value} onStateChange={onStateChange} onReport={report} />
        )}
        {["lines", "compare", "allocation"].includes(activity.type) && (
          <BillLines
            activity={activity}
            selected={state.row}
            onSelect={(index) => {
              onStateChange({ row: index });
              const { action, evidence, question } = activity.rows[index];
              report({ action, evidence, question });
            }}
          />
        )}
      </div>
      <div className="bill-actions">
        <button type="button" className="bill-reply" hidden={!state.asked} onClick={onReply}>
          Reply to Bo
        </button>
      </div>
    </section>
  );
}

// A card with two sides and a button to turn it over
function FlipCard({ activity, face, onFlip }) {
  const side = activity.faces[face];
  return (
    <>
      <div className="bill-face">
        <p className="bill-label">{side.label}</p>
        <p className="bill-face-amount">{side.amount}</p>
        <p className="bill-face-note">{side.note}</p>
      </div>
      <button type="button" className="bill-flip" aria-expanded={face === 1} onClick={onFlip}>
        {side.button}
      </button>
    </>
  );
}

// Lines on a bill ("lines"), two amounts side by side ("compare") or a split payment ("allocation")
function BillLines({ activity, selected, onSelect }) {
  const { type, rows } = activity;
  return (
    <>
      {type === "allocation" && <p className="bill-allocation-total">{activity.headline}</p>}
      <div className={`bill-controls bill-${type}`}>
        {rows.map((row, index) => (
          <button
            key={row.action}
            type="button"
            className="bill-option"
            data-selected={String(index === selected)}
            aria-pressed={index === selected}
            onClick={() => onSelect(index)}
          >
            <span className="bill-line-label">{row.label}</span>
            <strong className="bill-line-amount">{row.amount}</strong>
            {type === "compare" && <span className="bill-compare-detail">{row.note}</span>}
          </button>
        ))}
      </div>
      {type === "lines" && activity.total && (
        <div className="bill-total">
          <span className="bill-line-label">{activity.total.label}</span>
          <strong className="bill-line-amount">{activity.total.amount}</strong>
        </div>
      )}
      {type !== "compare" && (
        <p className="bill-annotation" aria-live="polite">
          {selected != null ? rows[selected].note : ""}
        </p>
      )}
    </>
  );
}

/*
  A slider. Moving it only updates the numbers on the paper; the finding is
  sent to the coach when the learner lets go (the browser's "change" event),
  so dragging doesn't fill the chat with questions.
*/
function RangeSlider({ activity, value, onStateChange, onReport }) {
  const inputRef = useRef(null);
  const { slider } = activity;
  const current = value ?? slider.start;
  const reading = readRange(activity, current);
  const fill = ((current - slider.min) / (slider.max - slider.min)) * 100;

  // React's onChange fires on every move, so the "let go" event is listened to directly
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return undefined;
    function handleRelease(event) {
      const { evidence, question } = readRange(activity, Number(event.target.value));
      onReport({ action: activity.action, evidence, question });
    }
    input.addEventListener("change", handleRelease);
    return () => input.removeEventListener("change", handleRelease);
  }, [activity, onReport]);

  return (
    <>
      <label className="bill-range-control">
        <span className="bill-range-heading">
          <span className="bill-label">{slider.label}</span>
          <strong className="bill-range-value">{reading.value}</strong>
        </span>
        <input
          ref={inputRef}
          type="range"
          className="bill-slider"
          aria-label={slider.label}
          aria-valuetext={reading.value}
          min={slider.min}
          max={slider.max}
          step={slider.step}
          value={current}
          onChange={(event) => onStateChange({ value: Number(event.target.value) })}
          style={{ "--bill-fill": `${fill}%` }}
        />
      </label>
      <dl className="bill-pair">
        {reading.amounts.map((item) => (
          <div key={item.label} className="bill-calc">
            <dt className="bill-label">{item.label}</dt>
            <dd className="bill-calc-value">{item.amount}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
