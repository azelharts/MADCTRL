export default function FeedbackModal() {
  return (
    <>
<div id="feedbackModal" className="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="feedbackTitle">
  <div className="modal-panel modal-panel-small" tabIndex={-1}>
    <div className="dialog-mark micro"><img src="/assets/logo.svg" alt="" width={24} height={24} />Community</div>
    <button className="modal-close" data-close-modal="feedbackModal" aria-label="Close feedback">×</button>
    <h2 id="feedbackTitle">Send feedback</h2>
    <p className="note">Describe what happened and what you expected. Include your keyboard model for device issues.</p>
    <label htmlFor="feedbackText">Your message</label>
    <textarea id="feedbackText" rows={6} placeholder="I was trying to…" defaultValue={""} />
    <div className="modal-actions">
      <a className="btn btn-quiet btn-small" href="https://ko-fi.com/azelharts" target="_blank" rel="noopener noreferrer">Open Ko-fi</a>
      <button id="btnCopyFeedback" className="btn btn-primary btn-small">Copy feedback</button>
    </div>
    <p id="feedbackStatus" className="note" aria-live="polite">Copy your message and paste it on Ko-fi. Nothing is sent automatically.</p>
  </div>
</div>
    </>
  );
}
