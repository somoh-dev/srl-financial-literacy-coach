import { useEffect, useId, useRef, useState } from "react";
import { PROMPT_LEVELS } from "../services/aiCoach.js";
import "./LearningCurve.css";

const LEVELS = [3, 2, 1];
const POINT_COLORS = { 1: "#fb7185", 2: "#ffc800", 3: "#58cc02" };
const ROW_Y = { 3: 20, 2: 60, 1: 100 };

export default function LearningCurve({ profile }) {
  const chart = useRef(null);
  const tipId = useId();
  const [selected, setSelected] = useState(null);
  const { entries, total } = profile;
  const active = selected && entries[selected.index];

  useEffect(() => {
    if (!active) return;
    function dismissOutside(event) {
      if (!chart.current?.contains(event.target)) setSelected(null);
    }
    function dismissOnEscape(event) {
      if (event.key === "Escape") setSelected(null);
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [active]);

  if (!total) return null;

  // Allow long sessions to scroll horizontally without stacking tap targets.
  const x = (index) => ((index + 0.5) / total) * 100;
  function showPoint(button, index, mode) {
    const rect = button.getBoundingClientRect();
    const left = rect.left + rect.width / 2 - chart.current.getBoundingClientRect().left;
    setSelected((previous) => {
      if (mode === "toggle" && previous?.index === index && previous.pinned) return null;
      return { index, left, pinned: mode === "toggle" };
    });
  }

  return (
    <div
      className="learning-curve"
      ref={chart}
      role="group"
      aria-label={`Learning curve over ${total} messages`}
      onPointerLeave={() => {
        if (!chart.current.querySelector(".curve-point:focus-visible")) {
          setSelected((point) => point?.pinned ? point : null);
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setSelected(null);
      }}
    >
      <div className="curve-labels" aria-hidden="true">
        {LEVELS.map((level) => <span key={level}>{PROMPT_LEVELS[level].name}</span>)}
      </div>
      <div className="curve-scroll" onScroll={(event) => {
        if (!selected) return;
        const viewport = event.currentTarget.getBoundingClientRect();
        const dot = event.currentTarget.querySelectorAll(".curve-point")[selected.index]?.getBoundingClientRect();
        if (!dot) return;
        const center = dot.left + dot.width / 2;
        if (center < viewport.left || center > viewport.right) setSelected(null);
        else setSelected({ ...selected, left: center - chart.current.getBoundingClientRect().left });
      }}>
        <div className="curve-series" style={{ minWidth: total * 28 }}>
          <svg viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true">
            {LEVELS.map((level) => (
              <line key={level} x1="0" x2="100" y1={ROW_Y[level]} y2={ROW_Y[level]}
                stroke="#d7e1da" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            ))}
            <polyline
              points={entries.map((entry, index) => `${x(index)},${ROW_Y[entry.level]}`).join(" ")}
              fill="none" stroke="#bfcfc5" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
            />
          </svg>
          {entries.map((entry, index) => (
            <button
              type="button"
              className="curve-point"
              key={index}
              style={{ left: `${x(index)}%`, top: ROW_Y[entry.level], "--dot": POINT_COLORS[entry.level] }}
              aria-label={`Message ${index + 1}, ${PROMPT_LEVELS[entry.level].name}`}
              aria-describedby={selected?.index === index ? tipId : undefined}
              data-current={selected?.index === index || undefined}
              onPointerMove={(event) => {
                if (event.pointerType === "mouse" && selected?.index !== index) {
                  showPoint(event.currentTarget, index, "hover");
                }
              }}
              onFocus={(event) => showPoint(event.currentTarget, index, "focus")}
              onClick={(event) => showPoint(event.currentTarget, index, "toggle")}
            />
          ))}
          <div className="curve-axis" aria-hidden="true">
            <span>{total === 1 ? "Message 1" : "First message"}</span>
            {total > 1 && <span>Latest</span>}
          </div>
        </div>
      </div>
      {active && (
        <div
          id={tipId}
          role="tooltip"
          className="curve-tooltip"
          style={{ "--anchor": `${selected.left}px` }}
        >
          <span className="curve-tooltip-label">Message {selected.index + 1} · {PROMPT_LEVELS[active.level].name}</span>
          <p>{active.text}</p>
        </div>
      )}
    </div>
  );
}
