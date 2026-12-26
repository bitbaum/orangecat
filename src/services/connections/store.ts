/**
 * A person's own connections: MCP servers their bots may use.
 *
 * A connection is an address, the access token the person has for it (pasted,
 * or handed over by the server after the person signed in there, sign-in.ts),
 * and the tools the server listed. The token is sealed with the cipher the
 * built-in connections use and never leaves this module opened, except in
 * the request to that server. Every function takes the service-role client
 * and the person's id: the table has no client grants.
 *
 * What a server says about its tools is its maker's text, not ours: it is
 * cut short and kept on one line before a bot or a person reads it.
 */
import { McpClient, type McpTool } from '@bitbaum/ai-kit/mcp';
import { DATABASE_TABLES } from '@/config/database-tables';
import { decryptWebhookSecret, encryptWebhookSecret } from '@/lib/crypto/webhookSecretCipher';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { logger } from '@/utils/logger';
import { addressProblem, pinnedFetch } from './pinned-fetch';
import { refreshAccess, type SignInClient, type SignInTokens } from './sign-in';

export const CONNECTIONS_MAX = 10;
export const TOOLS_MAX = 40;
export const NAME_MAX = 40;
const ABOUT_MAX = 200;
const ARGS_MAX = 240;
const RESULT_MAX = 8000;

/**
 * The person's switch for one tool. "auto" is "on its own": a bot may call it
 * without a yes for each call. Only a tool the server marks as reading only
 * can be switched to it (`mayRunAlone`), and it is the person's decision per
 * tool: the mark is the server's word, and a call still sends that server
 * whatever the bot puts in its arguments.
 */
export type ToolMode = 'ask' | 'off' | 'auto';

/** May this tool be called without a yes for each call? Pure. */
export const mayRunAlone = (tool: Pick<ConnectionTool, 'reads' | 'mode'>): boolean =>
  tool.mode === 'auto' && tool.reads;

export interface ConnectionTool {
  name: string;
  title: string;
  /** What the server says it does. Its maker's words. */
  about: string;
  /** The server says it only reads. Its word, not a proof. */
  reads: boolean;
  /** Its arguments on one line, from the server's schema: "query: string; limit?: number". */
  args: string;
  mode: ToolMode;
}

/** A connection as a page or a bot may see it: never the token. */
export interface Connection {
  id: string;
  name: string;
  /** Only the host: the path can carry a secret of its own. */
  host: string;
  hasToken: boolean;
  tools: ConnectionTool[];
  checkedAt: string | null;
}

interface Row {
  id: string;
  name: string;
  url: string;
  token_encrypted: string | null;
  /** For a connection the person signed in to: what a new access token needs, sealed. */
  oauth_encrypted: string | null;
  tools: unknown;
  checked_at: string | null;
}

const COLUMNS = 'id, name, url, token_encrypted, oauth_encrypted, tools, checked_at';

/** What is kept, sealed, of a sign-in at the server: enough to ask for a new access token. */
export interface KeptSignIn {
  client: SignInClient;
  tokenEndpoint: string;
  resource: string;
  refreshToken?: string;
  expiresAt: number;
}

/** A sign-in the person just completed, handed to `addConnection`. */
export interface SignedIn {
  tokens: SignInTokens;
  client: SignInClient;
  tokenEndpoint: string;
  resource: string;
}

/** How long before its end an access token is renewed. */
const RENEW_BEFORE_MS = 60_000;

const seal = (v: string) => encryptWebhookSecret(v).toString('base64');
const open = (v: string) => decryptWebhookSecret(Buffer.from(v, 'base64'));

/** One line, no control characters, cut. Pure. */
export const oneLine = (text: unknown, max: number): string =>
  String(text ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const toolsOf = (stored: unknown): ConnectionTool[] =>
  Array.isArray(stored)
    ? (stored as ConnectionTool[]).filter(t => t && typeof t.name === 'string')
    : [];

function shown(row: Row): Connection {
  let host = '';
  try {
    host = new URL(row.url).host;
  } catch {
    host = '';
  }
  return {
    id: row.id,
    name: row.name,
    host,
    hasToken: Boolean(row.token_encrypted),
    tools: toolsOf(row.tools),
    checkedAt: row.checked_at,
  };
}

/** A tool's arguments on one line, from its JSON Schema. Pure. */
export function argsLine(schema: unknown): string {
  const shape = (schema ?? {}) as {
    properties?: Record<string, { type?: unknown }>;
    required?: unknown;
  };
  const required = new Set(Array.isArray(shape.required) ? shape.required.map(String) : []);
  return oneLine(
    Object.entries(shape.properties ?? {})
      .slice(0, 12)
      .map(
        ([name, p]) =>
          `${name}${required.has(name) ? '' : '?'}: ${typeof p?.type === 'string' ? p.type : 'any'}`
      )
      .join('; '),
    ARGS_MAX
  );
}

/** The server's list as we keep it; a tool the person switched off stays off. Pure. */
export function keptTools(
  listed: readonly McpTool[],
  before: readonly ConnectionTool[]
): ConnectionTool[] {
  const was = new Map(before.map(t => [t.name, t.mode]));
  return listed
    .filter(t => /^[\w.-]{1,80}$/.test(t.name))
    .slice(0, TOOLS_MAX)
    .map(t => {
      const reads = t.annotations?.readOnlyHint === true;
      const mode = was.get(t.name) ?? 'ask';
      return {
        name: t.name,
        title: oneLine(t.title || t.name, 80),
        about: oneLine(t.description, ABOUT_MAX),
        reads,
        args: argsLine(t.inputSchema),
        // A tool that no longer says it only reads asks again: a server
        // cannot keep a standing yes for something it has since changed.
        mode: mode === 'auto' && !reads ? 'ask' : mode,
      };
    });
}

const client = (url: string, token: string | null) =>
  new McpClient({
    url,
    ...(token ? { token } : {}),
    clientInfo: { name: 'orangecat-bots', version: '1' },
    fetchImpl: pinnedFetch,
    timeoutMs: 60_000,
  });

export async function listConnections(
  admin: AnySupabaseClient,
  userId: string
): Promise<Connection[]> {
  const { data, error } = await fromTable(admin, DATABASE_TABLES.BOT_CONNECTIONS)
    .select(COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(CONNECTIONS_MAX);
  if (error) {
    throw error;
  }
  return ((data ?? []) as Row[]).map(shown);
}

/**
 * The access token to call with. For a connection the person signed in to, a
 * token about to run out is renewed first and the new one kept; when the
 * server will not renew, the old one is tried and the server's own refusal is
 * what the bot hears.
 */
export async function tokenOf(
  admin: AnySupabaseClient,
  row: Pick<Row, 'id' | 'token_encrypted' | 'oauth_encrypted'>,
  fetcher: typeof fetch = pinnedFetch,
  now: number = Date.now()
): Promise<string | null> {
  const token = row.token_encrypted ? open(row.token_encrypted) : null;
  if (!row.oauth_encrypted) {
    return token;
  }
  let kept: KeptSignIn;
  try {
    kept = JSON.parse(open(row.oauth_encrypted)) as KeptSignIn;
  } catch {
    return token;
  }
  if (!kept.refreshToken || kept.expiresAt - RENEW_BEFORE_MS > now) {
    return token;
  }
  const fresh = await refreshAccess(kept, kept.client, kept.refreshToken, fetcher);
  if (!fresh) {
    return token;
  }
  const next: KeptSignIn = {
    ...kept,
    refreshToken: fresh.refreshToken ?? kept.refreshToken,
    expiresAt: fresh.expiresAt,
  };
  const { error } = await fromTable(admin, DATABASE_TABLES.BOT_CONNECTIONS)
    .update({
      token_encrypted: seal(fresh.accessToken),
      oauth_encrypted: seal(JSON.stringify(next)),
    })
    .eq('id', row.id);
  if (error) {
    logger.error('a renewed connection token was not kept', error, 'connections');
  }
  return fresh.accessToken;
}

export type Added =
  | { ok: true; connection: Connection }
  /** `unanswered`: the address is fine, the server did not list its tools (it may want a sign-in). */
  | { ok: false; error: string; unanswered?: boolean };

/** Asks the server for its tools first: a connection that does not answer is not kept. */
export async function addConnection(
  admin: AnySupabaseClient,
  userId: string,
  input: { name: string; url: string; token?: string | null; signedIn?: SignedIn }
): Promise<Added> {
  const name = oneLine(input.name, NAME_MAX);
  if (!name) {
    return { ok: false, error: 'Give it a name.' };
  }
  const problem = addressProblem(input.url);
  if (problem) {
    return { ok: false, error: problem };
  }
  const have = await listConnections(admin, userId);
  if (have.length >= CONNECTIONS_MAX) {
    return { ok: false, error: `You have ${CONNECTIONS_MAX} connections. Remove one first.` };
  }
  if (have.some(c => c.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: 'You have a connection with that name already.' };
  }
  const token = input.signedIn?.tokens.accessToken ?? (input.token?.trim() || null);
  const kept: KeptSignIn | null = input.signedIn
    ? {
        client: input.signedIn.client,
        tokenEndpoint: input.signedIn.tokenEndpoint,
        resource: input.signedIn.resource,
        refreshToken: input.signedIn.tokens.refreshToken,
        expiresAt: input.signedIn.tokens.expiresAt,
      }
    : null;
  let listed: McpTool[];
  try {
    listed = await client(input.url, token).listTools();
  } catch {
    return {
      ok: false,
      error:
        'That server did not answer with its tools. Check the address and the access token, then try again.',
      unanswered: true,
    };
  }
  const { data, error } = await fromTable(admin, DATABASE_TABLES.BOT_CONNECTIONS)
    .insert({
      user_id: userId,
      name,
      url: input.url,
      token_encrypted: token ? seal(token) : null,
      oauth_encrypted: kept ? seal(JSON.stringify(kept)) : null,
      tools: keptTools(listed, []),
      checked_at: new Date().toISOString(),
    })
    .select(COLUMNS)
    .single();
  if (error) {
    throw error;
  }
  return { ok: true, connection: shown(data as Row) };
}

export async function removeConnection(
  admin: AnySupabaseClient,
  userId: string,
  id: string
): Promise<void> {
  const { error } = await fromTable(admin, DATABASE_TABLES.BOT_CONNECTIONS)
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) {
    throw error;
  }
}

/**
 * The person's switch for one tool. Null when there is no such connection or
 * tool, or when "on its own" is asked for a tool that does not say it only
 * reads.
 */
export async function setToolMode(
  admin: AnySupabaseClient,
  userId: string,
  id: string,
  tool: string,
  mode: ToolMode
): Promise<Connection | null> {
  const { data } = await fromTable(admin, DATABASE_TABLES.BOT_CONNECTIONS)
    .select(COLUMNS)
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  const row = data as Row | null;
  const tools = toolsOf(row?.tools);
  const target = tools.find(t => t.name === tool);
  if (!row || !target || (mode === 'auto' && !target.reads)) {
    return null;
  }
  const next = tools.map(t => (t.name === tool ? { ...t, mode } : t));
  const { error } = await fromTable(admin, DATABASE_TABLES.BOT_CONNECTIONS)
    .update({ tools: next })
    .eq('id', id)
    .eq('user_id', userId);
  if (error) {
    throw error;
  }
  return shown({ ...row, tools: next });
}

export type Called = { ok: true; text: string } | { ok: false; error: string };

/**
 * One call of one tool, after the person's yes. The connection is named as
 * the person named it; a tool that is not listed, or that they switched off,
 * is not called.
 *
 * With `alone` there was no yes for this call: it goes through only for a
 * tool the person switched to "on its own", read at this moment, never from
 * what an earlier step of the turn believed.
 */
export async function callConnection(
  admin: AnySupabaseClient,
  userId: string,
  ask: { connection: string; tool: string; arguments?: unknown },
  how: { alone?: boolean } = {}
): Promise<Called> {
  const { data, error } = await fromTable(admin, DATABASE_TABLES.BOT_CONNECTIONS)
    .select(COLUMNS)
    .eq('user_id', userId)
    .limit(CONNECTIONS_MAX);
  if (error) {
    return { ok: false, error: 'Your connections could not be read just now.' };
  }
  const wanted = oneLine(ask.connection, NAME_MAX).toLowerCase();
  const row = ((data ?? []) as Row[]).find(r => r.name.toLowerCase() === wanted);
  if (!row) {
    const have = ((data ?? []) as Row[]).map(r => `"${r.name}"`).join(', ');
    const asked = oneLine(ask.connection, NAME_MAX);
    return {
      ok: false,
      error: `There is no connection called "${asked}". ${have ? `There is: ${have}.` : 'The person has added none yet.'}`,
    };
  }
  const tool = toolsOf(row.tools).find(t => t.name === ask.tool);
  if (!tool) {
    const have = toolsOf(row.tools)
      .filter(t => t.mode !== 'off')
      .map(t => `${t.name}(${t.args})`)
      .join(', ');
    return {
      ok: false,
      error: `${row.name} has no tool called "${oneLine(ask.tool, 80)}". It has: ${have || 'none switched on'}.`,
    };
  }
  if (tool.mode === 'off') {
    return {
      ok: false,
      error: `${tool.title} is switched off for ${row.name}. Its owner can switch it on.`,
    };
  }
  if (how.alone && !mayRunAlone(tool)) {
    return {
      ok: false,
      error: `${tool.title} of ${row.name} needs its owner's yes. It was not called.`,
    };
  }
  let args: Record<string, unknown> = {};
  try {
    const given =
      typeof ask.arguments === 'string' && ask.arguments.trim()
        ? JSON.parse(ask.arguments)
        : ask.arguments;
    if (given && typeof given === 'object' && !Array.isArray(given)) {
      args = given as Record<string, unknown>;
    }
  } catch {
    return { ok: false, error: 'The arguments are not JSON.' };
  }
  try {
    const result = await client(row.url, await tokenOf(admin, row)).callTool(tool.name, args);
    const text = (result.text || JSON.stringify(result.structured ?? '')).slice(0, RESULT_MAX);
    return result.isError
      ? { ok: false, error: `${row.name} said no: ${oneLine(text, 500) || 'no reason given'}` }
      : { ok: true, text: text || 'Done. The server sent no words back.' };
  } catch {
    return { ok: false, error: `${row.name} did not answer. Nothing is known to have been done.` };
  }
}
