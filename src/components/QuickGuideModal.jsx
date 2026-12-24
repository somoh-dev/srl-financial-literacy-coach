import { useEffect, useRef, useState } from "react";

// What Bo says at each stage of the practice ticket
const PROMPTS = {
  front: "Turn over the ticket to see what the $22 includes.",
  back: "Which line adds to the price of the seat? Tap it.",
  seat: "The seat was advertised at $20. Which line accounts for the other $2?",
  fee: "If you bought two seats, would you pay this fee once or twice? What would you check?",
};

/*
  The Quick guide: a practice ticket the learner can turn over before the
  lesson. It is only shown while open (App renders it then), never touches
  the lesson, the chat or the session log.

  params:
    fromLauncher  true when opened with the "Quick guide" button, false on the first visit
    onClose       called after the dialog has closed
*/
export default function QuickGuideModal({ fromLauncher, onClose }) {
  const dialogRef = useRef(null);
  const frontRef = useRef(null);
  const seatRef = useRef(null);
  // Which button gets the keyboard focus after the ticket is turned
  const focusAfterTurn = useRef(null);
  const scrollBeforeOpen = useRef({ left: 0, top: 0 });
  // "front" | "back" | "seat" | "fee"
  const [stage, setStage] = useState("front");

  /*
    Opens the dialog as a modal and keeps the page from scrolling behind it.
    The CSS in quick-guide.css fixes the body at --bo-guide-scroll-top.
  */
  useEffect(() => {
    const dialog = dialogRef.current;
    scrollBeforeOpen.current = { left: window.scrollX, top: window.scrollY };
    document.body.style.setProperty("--bo-guide-scroll-top", `${-window.scrollY}px`);
    if (!dialog.open) dialog.showModal();
    frontRef.current?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.removeProperty("--bo-guide-scroll-top");
    };
  }, []);

  // Move the focus to the side of the ticket that is now showing
  useEffect(() => {
    const target = focusAfterTurn.current === "front" ? frontRef.current : focusAfterTurn.current === "seat" ? seatRef.current : null;
    focusAfterTurn.current = null;
    target?.focus({ preventScroll: true });
  }, [stage]);

  // Shows another stage of the ticket. focusTarget ("front" or "seat") gets the focus after it
  function turnTo(nextStage, focusTarget = null) {
    focusAfterTurn.current = focusTarget;
    setStage(nextStage);
  }

  // Closes the guide and puts the focus and the scroll position back where they were
  function dismiss() {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    const target = fromLauncher
      ? document.getElementById("bo-guide-open")
      : (document.getElementById("story-title") ?? document.getElementById("bo-guide-open"));
    target?.focus({ preventScroll: true });
    window.scrollTo({ ...scrollBeforeOpen.current, behavior: "instant" });
    onClose();
  }

  const isFaceUp = stage === "front";
  const isFinished = stage === "fee";

  return (
    <dialog
      ref={dialogRef}
      id="bo-quick-guide"
      className="bo-guide"
      data-stage={stage}
      aria-labelledby="bo-guide-title"
      aria-describedby="bo-guide-prompt"
      onCancel={(event) => {
        // Escape closes the guide the same way as "Skip guide"
        event.preventDefault();
        dismiss();
      }}
    >
      <div className="bo-guide-shell">
        <header className="bo-guide-bar">
          <span>Quick guide</span>
          <button className="bo-guide-skip" type="button" onClick={dismiss}>
            Skip guide
          </button>
        </header>
        <div className="bo-guide-stage">
          <div className="bo-guide-copy">
            <h2 id="bo-guide-title">Try a ticket with Bo</h2>
            <p id="bo-guide-prompt" aria-live="polite" aria-atomic="true">
              {PROMPTS[stage]}
            </p>
            <span className="bo-guide-fox" aria-hidden="true" />
          </div>
          <div className="bo-guide-desk">
            <div className="bo-guide-sheet">
              <button
                ref={frontRef}
                type="button"
                className="bo-guide-ticket bo-guide-front"
                aria-label="Flip ticket"
                hidden={!isFaceUp}
                onClick={() => turnTo("back", "seat")}
              >
                <span className="bo-guide-ticket-name">Evening show</span>
                <span className="bo-guide-total-label">Total paid</span>
                <strong className="bo-guide-price">$22</strong>
                <span className="bo-guide-flip">
                  Flip ticket <span aria-hidden="true">↻</span>
                </span>
              </button>
              <div className="bo-guide-ticket bo-guide-back" hidden={isFaceUp}>
                <div className="bo-guide-ticket-name">Ticket details</div>
                <div className="bo-guide-items">
                  <button ref={seatRef} type="button" aria-pressed={stage === "seat"} onClick={() => turnTo("seat")}>
                    <span>Seat</span> <strong>$20</strong>
                  </button>
                  <button type="button" aria-pressed={isFinished} onClick={() => turnTo("fee")}>
                    <span>Booking fee</span> <strong>$2</strong>
                  </button>
                </div>
                <button type="button" className="bo-guide-turn-back" onClick={() => turnTo("front", "front")}>
                  Flip back <span aria-hidden="true">↶</span>
                </button>
              </div>
            </div>
          </div>
        </div>
        <footer className="bo-guide-finish" hidden={!isFinished}>
          <p>At each lesson check, explain your choice to Bo to continue.</p>
          <button type="button" className="bo-guide-start" onClick={dismiss}>
            {fromLauncher ? "Back to lesson" : "Start lesson"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
