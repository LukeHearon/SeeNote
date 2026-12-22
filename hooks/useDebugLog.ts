import { useCallback, useEffect, useRef, useState } from 'react';
import type { DebugLog } from '../components/DebugConsole';

/** Oldest entries are dropped past this, so a long session can't grow without bound. */
const MAX_LOGS = 2000;
/** How often buffered entries reach React state. */
const FLUSH_MS = 1000;

/**
 * The debug console's log, shared by both windows.
 *
 * `addLog` used to set React state on every call, which re-rendered the whole
 * window each time — several times a second during video playback, where the
 * decoder and the transport log as they go. Entries now collect in a buffer and
 * reach state at most once per FLUSH_MS.
 */
export function useDebugLog() {
  const [debugLogs, setDebugLogs] = useState<DebugLog[]>([]);
  const bufferRef = useRef<DebugLog[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    timerRef.current = null;
    const pending = bufferRef.current;
    if (pending.length === 0) return;
    bufferRef.current = [];
    setDebugLogs(prev => {
      const next = prev.concat(pending);
      return next.length > MAX_LOGS ? next.slice(next.length - MAX_LOGS) : next;
    });
  }, []);

  const addLog = useCallback((msg: string, type: 'info' | 'error' = 'info') => {
    bufferRef.current.push({ time: new Date().toLocaleTimeString(), msg, type });
    if (timerRef.current === null) timerRef.current = setTimeout(flush, FLUSH_MS);
  }, [flush]);

  const clearLogs = useCallback(() => {
    bufferRef.current = [];
    setDebugLogs([]);
  }, []);

  useEffect(() => () => { if (timerRef.current !== null) clearTimeout(timerRef.current); }, []);

  return { debugLogs, addLog, clearLogs };
}
