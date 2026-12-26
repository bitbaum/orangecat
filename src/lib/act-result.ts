/** What a service answers when somebody does something: done, or why not, in words. */

export type ActRefusal = { ok: false; status: 400 | 403 | 404 | 409; message: string };
export type ActResult<T = Record<string, never>> = { ok: true; data: T } | ActRefusal;

export const refuse = (status: ActRefusal['status'], message: string): ActRefusal => ({
  ok: false,
  status,
  message,
});

export const DONE = { ok: true, data: {} } as const;
