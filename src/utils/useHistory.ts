import { useState, useCallback, useEffect, useRef } from 'react';

const MAX_HISTORY = 30;
const COALESCE_WINDOW_MS = 600;

export function shouldIgnoreGlobalShortcut(e: KeyboardEvent): boolean {
  const target = e.target as HTMLElement | null;
  const isTyping = !!target && (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
  const hasOpenDialog =
    typeof document !== 'undefined' &&
    !!document.querySelector('[role="dialog"], [aria-modal="true"]');
  return isTyping || e.altKey || hasOpenDialog;
}

export function useHistory<T>(initial: T, isEnabled: boolean = true) {
  const [history, setHistory] = useState<{ state: T; canUndo: boolean; canRedo: boolean }>({
    state: initial,
    canUndo: false,
    canRedo: false,
  });
  const stateRef = useRef<T>(initial);
  const pastRef = useRef<T[]>([]);
  const futureRef = useRef<T[]>([]);
  const lastPushTimeRef = useRef<number>(0);
  const lastCoalesceKeyRef = useRef<string | undefined>(undefined);

  const commit = useCallback((next: T) => {
    stateRef.current = next;
    setHistory({
      state: next,
      canUndo: pastRef.current.length > 0,
      canRedo: futureRef.current.length > 0,
    });
  }, []);

  const set = useCallback((updater: T | ((prev: T) => T), options?: { coalesceKey?: string }) => {
    const prev = stateRef.current;
    const next = typeof updater === 'function' ? (updater as (prev: T) => T)(prev) : updater;
    if (Object.is(next, prev)) return;
    const now = Date.now();
    const key = options?.coalesceKey;
    const shouldCoalesce =
      !!key &&
      key === lastCoalesceKeyRef.current &&
      now - lastPushTimeRef.current < COALESCE_WINDOW_MS &&
      pastRef.current.length > 0;
    if (!shouldCoalesce) {
      pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), prev];
    }
    lastPushTimeRef.current = now;
    lastCoalesceKeyRef.current = key;
    futureRef.current = [];
    commit(next);
  }, [commit]);

  const undo = useCallback(() => {
    if (pastRef.current.length === 0) return;
    lastPushTimeRef.current = 0;
    lastCoalesceKeyRef.current = undefined;
    const current = stateRef.current;
    const previous = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [...futureRef.current, current];
    commit(previous);
  }, [commit]);

  const redo = useCallback(() => {
    if (futureRef.current.length === 0) return;
    lastPushTimeRef.current = 0;
    lastCoalesceKeyRef.current = undefined;
    const current = stateRef.current;
    const next = futureRef.current[futureRef.current.length - 1];
    futureRef.current = futureRef.current.slice(0, -1);
    pastRef.current = [...pastRef.current, current];
    commit(next);
  }, [commit]);

  const { state, canUndo, canRedo } = history;

  // Keyboard shortcuts
  useEffect(() => {
    if (!isEnabled) return;
    const handler = (e: KeyboardEvent) => {
      if (shouldIgnoreGlobalShortcut(e)) return;

      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      }
      if ((e.ctrlKey || e.metaKey) && ((key === 'z' && e.shiftKey) || key === 'y')) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [undo, redo, isEnabled]);

  return { state, set, undo, redo, canUndo, canRedo };
}
