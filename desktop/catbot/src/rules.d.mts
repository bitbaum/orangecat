export const HOME_URL: string;
export const START_PATH: string;
export const PROTOCOL: string;
export const AGENT_MARK: string;
export const NOTIFY_EVERY_MS: number;
export const SIGN_IN: { start: string; ask: string; finish: string; exchange: string };
export const SIGN_IN_HEADER: string;
export const SIGN_IN_WAIT_MS: number;
export type Where = 'window' | 'browser' | 'refuse';
export type UnreadRow = {
  id: string;
  message: string;
  action_url?: string | null;
  metadata?: { title?: unknown } | null;
};
export function homeOrigin(given?: string | null): string;
export function whereItGoes(
  url: string,
  home: string,
  how?: { from?: string; newWindow?: boolean }
): Where;
export function pageForLink(link: string, home: string): string;
export function linkIn(argv: readonly string[]): string | null;
export function newToShow(
  unread: unknown,
  seen: ReadonlySet<string> | null
): { show: UnreadRow[]; seen: Set<string> };
export function asNotice(n: UnreadRow, home: string): { title: string; body: string; url: string };
export function saneBounds(saved: unknown): {
  width: number;
  height: number;
  x?: number;
  y?: number;
};
export function isSignInStart(url: string, home: string): boolean;
export function signInAskUrl(home: string, challenge: string): string;
export function signInCode(link: string): string | null;
export function signInFinishUrl(
  home: string,
  code: string | null,
  pending: { verifier: string; at: number } | null,
  now?: number
): string | null;
export function withSignInSecret(
  headers: Record<string, string | string[]> | undefined,
  pending: { verifier: string; at: number } | null,
  now?: number
): Record<string, string | string[]>;
