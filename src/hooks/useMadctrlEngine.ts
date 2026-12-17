import { useLayoutEffect, useRef } from 'react';
import { initMadctrlEngine } from '../engine/index.ts';

/**
 * Initializes the imperative WebHID/render controller exactly once after React
 * mounts the studio DOM, then attaches animated ASCII art to modals and docs.
 */
export function useMadctrlEngine(): void {
  const initialized = useRef(false);

  useLayoutEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    initMadctrlEngine();
    window.MadAscii?.mountAll();
  }, []);
}
