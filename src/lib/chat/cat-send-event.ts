/**
 * Ask the Cat something from outside its composer.
 *
 * The chat panel owns sending; controls that live beside it (the toolbar's
 * Loki sheet, for one) dispatch this event with the words, and the panel sends
 * them as if typed — one send path, so quota, history and pending actions all
 * behave the same.
 *
 * `send: false` only puts the words in the box for the person to finish. A
 * template ("Send this task to my Loki projects: ") used to be sent as it
 * stood, unfinished, spending one of the day's free messages.
 */
export const CAT_SEND_EVENT = 'oc:cat-send';

export interface CatSendDetail {
  text: string;
  send: boolean;
}

export function askCat(text: string, options: { send?: boolean } = {}): void {
  window.dispatchEvent(
    new CustomEvent<CatSendDetail>(CAT_SEND_EVENT, {
      detail: { text, send: options.send ?? true },
    })
  );
}

/**
 * Words for the Cat that wait for its chat to open on the next page: a task's
 * "Send to… the Cat" stores them and opens the Cat, and the chat panel sends
 * them once it is ready (usePendingCatAsk). Session-only, read once.
 */
export const CAT_PENDING_ASK_KEY = 'oc:cat-pending-ask';

export function askCatOnOpen(text: string): void {
  try {
    window.sessionStorage.setItem(CAT_PENDING_ASK_KEY, text);
  } catch {
    // Storage off: the Cat opens without the words; nothing else breaks.
  }
}

export function takePendingCatAsk(): string | null {
  try {
    const text = window.sessionStorage.getItem(CAT_PENDING_ASK_KEY);
    window.sessionStorage.removeItem(CAT_PENDING_ASK_KEY);
    return text?.trim() ? text : null;
  } catch {
    return null;
  }
}
