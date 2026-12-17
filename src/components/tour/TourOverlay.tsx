export default function TourOverlay() {
  return (
    <>
<div id="tourOverlay" className="tour-root hidden" aria-live="polite">
  <div id="tourSpotlight" className="tour-spotlight" />
  <div id="tourBlockers" className="tour-blockers" />
  <div id="tourTooltip" className="tour-tooltip" role="dialog" aria-modal="true" aria-labelledby="tourTitle">
    <div id="tourArrow" className="tour-arrow" aria-hidden="true" />
    <div className="tour-head">
      <span id="tourStepLabel" className="micro">Step 1 / 6</span>
      <button id="tourSkip" className="tour-skip" type="button">Skip tour</button>
    </div>
    <h3 id="tourTitle" />
    <p id="tourBody" />
    <div className="tour-progress" id="tourProgress" aria-hidden="true" />
    <div className="tour-actions">
      <button id="tourPrev" className="btn btn-quiet btn-small" type="button">Back</button>
      <button id="tourNext" className="btn btn-primary btn-small" type="button">Next</button>
    </div>
  </div>
</div>
    </>
  );
}
