/**
 * The planner's routes, answered in a test: what a page asks for, in the
 * order it asked. An address nobody answers is a 404, so a page that calls
 * the wrong one fails its test.
 */
import { fireEvent } from '@testing-library/react';
import { vi } from 'vitest';

export interface PlannerCallSeen {
  method: string;
  path: string;
  search: URLSearchParams;
  body: Record<string, unknown>;
}
type Answer = (call: PlannerCallSeen) => unknown | Promise<unknown>;

/** A refusal, as the routes write one. */
export const refusedWith = (message: string, status = 409) =>
  new Response(JSON.stringify({ error: { message } }), { status });

/** Keys are "PATCH /api/planner/tasks/t1"; a plain value answers as `data`. */
export function stubPlannerFetch(answers: Record<string, Answer>) {
  const calls: PlannerCallSeen[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input, 'https://app.test');
      const call: PlannerCallSeen = {
        method: init?.method ?? 'GET',
        path: url.pathname,
        search: url.searchParams,
        body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
      };
      calls.push(call);
      const answer = answers[`${call.method} ${call.path}`];
      if (!answer) {
        return refusedWith('Not found', 404);
      }
      const said = await answer(call);
      return said instanceof Response
        ? said
        : new Response(JSON.stringify({ data: said }), { status: 200 });
    })
  );
  return {
    calls,
    /** The bodies sent to one address, without the clock every call carries. */
    sent: (method: string, path: string) =>
      calls
        .filter(c => c.method === method && c.path === path)
        .map(({ body: { zone: _zone, ...rest } }) => rest),
  };
}

/** jsdom has no modal dialogs; a sheet is an open one. */
export function openDialogs() {
  const dialog = window.HTMLDialogElement.prototype;
  dialog.showModal = function showModal() {
    this.open = true;
  };
  dialog.close = function close() {
    this.open = false;
  };
}

/** Tap into a field, type, and tap somewhere else (the field asks where the tap went). */
export function typeAndLeave(field: HTMLElement, value: string) {
  field.focus();
  fireEvent.change(field, { target: { value } });
  field.blur();
  fireEvent.pointerDown(document.body);
}
