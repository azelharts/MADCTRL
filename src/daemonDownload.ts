import type { MouseEvent } from 'react';

export const portableTray = import.meta.env.MADCTRL_PORTABLE_TRAY === true;
export const sourcePath = '/background/MADCTRL-Background-Daemon.zip';
export const daemonPath = portableTray ? '/background/MADCTRL-Tray.exe' : sourcePath;

/** Static mirrors can share a single build. Stamp their own origin when downloading the tray app. */
export async function downloadDaemon(event: MouseEvent<HTMLAnchorElement>) {
  const anchor = event.currentTarget;
  if (anchor.getAttribute('href') !== sourcePath || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (anchor.getAttribute('aria-busy') === 'true') return;
  anchor.setAttribute('aria-busy', 'true');
  const link = document.createElement('a');
  link.download = 'MADCTRL-Background-Daemon.zip';
  link.href = sourcePath;
  try {
    // Load the template as a lazy asset. This also works when a desktop download
    // manager claims the direct ZIP link before fetch can read its response.
    const [{ unzipSync, zipSync, strToU8 }, { default: template }] = await Promise.all([
      import('fflate'), import('../background/MADCTRL-Background-Daemon.zip?url&inline'),
    ]);
    const files = unzipSync(Uint8Array.from(atob(template.split(',')[1]), c => c.charCodeAt(0)));
    files['studio-url.txt'] = strToU8((import.meta.env.MADCTRL_STUDIO_URL || location.origin) + '/');
    const blob = new Blob([new Uint8Array(zipSync(files))], { type: 'application/zip' });
    link.href = URL.createObjectURL(blob);
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch {
    // Preserve the direct download if the optional packaging chunk cannot load.
  } finally {
    anchor.removeAttribute('aria-busy');
  }
  link.click();
}
