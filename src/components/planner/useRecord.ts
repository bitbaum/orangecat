'use client';

/**
 * One to-do or one calendar entry, read, and written a field at a time. Edits
 * go one after another, in the order they were made, so a slow answer never
 * puts an older word back. The last change can be taken back.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlannerAnswer } from './planner-call';

export type RecordState = 'loading' | 'failed' | 'gone' | 'ready';

/** What the planner answers a change with: how to take it back. */
export interface TakeBack {
  arguments: Record<string, unknown>;
}
type Written<T> = T & { undo?: TakeBack | null };

export function useRecord<T extends object, E extends Record<string, unknown>>(
  /** Both must keep their identity between renders. */
  read: () => Promise<PlannerAnswer<T>>,
  change: (edit: E) => Promise<PlannerAnswer<Written<T>>>,
  /** A change was kept: whoever lists it reads again. */
  onChanged: () => unknown
) {
  const [record, setRecord] = useState<T | null>(null);
  const [state, setState] = useState<RecordState>('loading');
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [undo, setUndo] = useState<TakeBack | null>(null);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);
  const changed = useRef(onChanged);
  useEffect(() => {
    changed.current = onChanged;
  }, [onChanged]);

  const reload = useCallback(async () => {
    const answer = await read();
    // What is being written is newer than what was just read.
    if (waiting.current > 0) {
      return;
    }
    if (answer.ok) {
      setRecord(answer.data);
      setState('ready');
    } else {
      // One that was open stays open: a look that failed does not mean it is gone.
      setState(was => (answer.gone ? 'gone' : was === 'ready' ? was : 'failed'));
    }
  }, [read]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Make a change after the ones before it; null when kept, else why not. */
  const write = useCallback((call: () => Promise<PlannerAnswer<Written<T>>>) => {
    waiting.current += 1;
    setSaving('saving');
    const mine = line.current.then(call).then(answer => {
      waiting.current -= 1;
      if (answer.ok) {
        setRecord(answer.data);
        setUndo(answer.data.undo ?? null);
        changed.current();
      } else if (answer.gone) {
        setState('gone');
      }
      setSaving(waiting.current > 0 ? 'saving' : answer.ok ? 'saved' : 'idle');
      return answer.ok ? null : answer.error;
    });
    line.current = mine;
    return mine;
  }, []);

  const save = useCallback((edit: E) => write(() => change(edit)), [change, write]);

  const takeBack = useCallback(async () => {
    if (!undo) {
      return null;
    }
    // The planner wrote it as the same call that changes things.
    const refused = await save(undo.arguments as E);
    if (!refused) {
      // Taking back is the end of it, not one more change to take back.
      setUndo(null);
    }
    return refused;
  }, [save, undo]);

  const retry = useCallback(() => {
    setState('loading');
    void reload();
  }, [reload]);

  return {
    record,
    state,
    saving,
    canTakeBack: undo !== null,
    save,
    write,
    takeBack,
    reload,
    retry,
  };
}
