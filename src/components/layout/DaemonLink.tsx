import { daemonPath, downloadDaemon, portableTray } from '../../daemonDownload';

export default function DaemonLink() {
  return (
    <a id="btnDownloadDaemon" className="icon-btn download-btn has-tip"
      href={daemonPath} onClick={downloadDaemon} download aria-label={portableTray ? 'Download Windows tray app' : 'Download daemon ZIP'}
      data-tip={portableTray ? 'Windows x64 · Portable EXE · No Python installation needed' : 'Download the Windows daemon source ZIP for this studio. Requires Python 3.11 or later.'}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
        <path d="M12 3v11m0 0l-4-4m4 4l4-4M4 19h16" />
      </svg>
      <span className="download-label">
        <span className="dl-long">{portableTray ? 'Download tray app' : 'Download daemon'}</span>
        <span className="dl-short">Download</span>
      </span>
    </a>
  );
}
