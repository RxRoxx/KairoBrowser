import { useCallback, useEffect, useRef, useState } from 'react';

const CLOSE_DELAY_MS = 280;

/** Hover-reveal for auto-hide sidebar (Zen / Helium style). */
export function useSidebarPeek(enabled: boolean) {
  const [peeking, setPeeking] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const open = useCallback(() => {
    clearTimer();
    setPeeking(true);
  }, [clearTimer]);

  const scheduleClose = useCallback(() => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      setPeeking(false);
      timerRef.current = null;
    }, CLOSE_DELAY_MS);
  }, [clearTimer]);

  useEffect(() => {
    if (!enabled) {
      clearTimer();
      setPeeking(false);
    }
  }, [clearTimer, enabled]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  return {
    peeking: enabled && peeking,
    open,
    scheduleClose,
    clearTimer,
  };
}
