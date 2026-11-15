/**
 * What a to-do carries besides its words: photos, text files and links. The
 * shape and the pure readers, safe for the browser; storing and signing are
 * in task-attachments.ts, on the server.
 *
 * A link typed into the line ("Read https://hack.zurich/rules tomorrow")
 * leaves the title and becomes a link on the task, so the day parser never
 * reads a date out of a path and the title stays words. The Cat and the bots
 * add tasks through the same createTask, so their links go the same way.
 */

export const TASK_ATTACHMENTS_MAX = 8;
export const TASK_FILES_MAX = 5;
/** Raw bytes of one photo, as chatkit's default limit allows. */
export const TASK_IMAGE_BYTES_MAX = 2_800_000;
export const TASK_TEXT_CHARS_MAX = 100_000;

export type TaskAttachment =
  | { kind: 'image'; path: string; name: string; mimeType: string }
  | { kind: 'text'; path: string; name: string }
  | { kind: 'link'; url: string; label: string };

export type TaskLink = Extract<TaskAttachment, { kind: 'link' }>;

const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>"']+/gi;
/** Punctuation that ends a sentence, not the address. */
const TRAILING = /[.,;:!?)\]}]+$/;

/** Links in a line, and the line without them. Pure. */
export function linksIn(line: string): { rest: string; links: TaskLink[] } {
  const links: TaskLink[] = [];
  const seen = new Set<string>();
  const rest = line.replace(URL_IN_TEXT, raw => {
    const trail = raw.match(TRAILING)?.[0] ?? '';
    const text = trail ? raw.slice(0, -trail.length) : raw;
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      return raw;
    }
    if (!seen.has(url.href) && links.length < TASK_ATTACHMENTS_MAX) {
      seen.add(url.href);
      links.push({ kind: 'link', url: url.href, label: url.hostname.replace(/^www\./, '') });
    }
    return trail;
  });
  return { rest: rest.replace(/\s+/g, ' ').trim(), links };
}

/** A path is the owner's task file when it sits in their own tasks folder. Pure. */
export function isOwnTaskFilePath(path: string, userId: string): boolean {
  return (
    path.startsWith(`${userId}/tasks/`) &&
    !path.includes('..') &&
    /^[\w-]+\/tasks\/[\w-]+\.\w+$/.test(path)
  );
}

/** What the database holds, read back defensively: anything malformed is dropped. Pure. */
export function taskAttachmentsOf(value: unknown): TaskAttachment[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((a): TaskAttachment[] => {
    if (!a || typeof a !== 'object') {
      return [];
    }
    const r = a as Record<string, unknown>;
    if (r.kind === 'link' && typeof r.url === 'string' && /^https?:\/\//.test(r.url)) {
      return [{ kind: 'link', url: r.url, label: String(r.label ?? r.url) }];
    }
    if ((r.kind === 'image' || r.kind === 'text') && typeof r.path === 'string') {
      const name = String(r.name ?? r.path.split('/').pop());
      return r.kind === 'image'
        ? [{ kind: 'image', path: r.path, name, mimeType: String(r.mimeType ?? 'image/jpeg') }]
        : [{ kind: 'text', path: r.path, name }];
    }
    return [];
  });
}
