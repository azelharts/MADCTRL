import { daemonPath, downloadDaemon } from '../../daemonDownload';

export default function DaemonLink() {
  return (
    <a id="btnDownloadDaemon" className="icon-btn download-btn has-tip"
      href={daemonPath} onClick={downloadDaemon} download aria-label="Download daemon ZIP"
      data-tip="Download the Windows daemon to keep lighting active after closing the browser.">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
        <path d="M12 3v11m0 0l-4-4m4 4l4-4M4 19h16" />
      </svg>
      <span className="download-label">
        <span className="dl-long">Download daemon</span>
        <span className="dl-short">Download</span>
      </span>
    </a>
  );
}
