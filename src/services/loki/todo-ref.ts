/**
 * What OrangeCat sends to Loki with a task so that the answer finds its to-do
 * again: "todo:<id>". Loki hands it back as it came. Pure.
 */
const TODO_REF = /^todo:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export const todoRef = (taskId: string): string => `todo:${taskId}`;

/** The to-do a ref names, or null when it names none. */
export const todoOfRef = (ref: unknown): string | null =>
  typeof ref === 'string' ? (TODO_REF.exec(ref)?.[1] ?? null) : null;
