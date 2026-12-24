/**
 * What an MCP tool is here, and the few answers every tool gives the same way.
 * Its own file so that the families of tools (tools.ts, planner/) can share it
 * without importing each other.
 */
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { z } from 'zod';
import { SITE_URL } from '@/config/brand';
import { hasScope } from '@/lib/api/resolveRequestAuth';
import { OAUTH_RESOURCES, OAUTH_SCOPES } from '@/lib/oauth/config';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import type { McpCaller } from './auth';

export interface McpToolContext {
  caller: McpCaller;
  /** The inbound MCP request — origin + client-IP hop for bridged v1 calls. */
  request: Request;
}

export interface McpTool {
  name: string;
  title: string;
  description: string;
  /** The scope this tool needs, or null when any connected caller may use it. */
  scope: string | null;
  /** When the scope depends on the arguments (which type to list), per call. */
  scopeFor?: (args: Record<string, unknown>) => string;
  inputSchema: z.ZodRawShape;
  /** What `structuredContent` looks like. The SDK checks every answer against it. */
  outputSchema?: z.ZodRawShape;
  readOnly: boolean;
  /** It takes something away, or runs something for good. */
  destructive?: boolean;
  /** Calling it twice is the same as calling it once. */
  idempotent?: boolean;
  /** It can reach other people. */
  openWorld?: boolean;
  run(args: Record<string, unknown>, ctx: McpToolContext): Promise<CallToolResult>;
}

/** A result as both prose-readable JSON text and structured content. */
export function ok(summary: string, data: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: 'text', text: `${summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

export function toolError(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

/** What nobody is given without asking for it by name. */
const ASKED_BY_NAME = new Set<string>(
  OAUTH_RESOURCES.orangecat.scopes.filter(
    s => !(OAUTH_RESOURCES.orangecat.defaultScopes as readonly string[]).includes(s)
  )
);

/**
 * Whether this connection has a permission. A key made with "full access" is
 * one that somebody put in their website to sell things there. It was made
 * before to-dos and approvals could be reached from outside, and must not read
 * their owner's calendar or say yes for them now: those are named, or not had.
 */
export const mayUse = (caller: McpCaller, scope: string): boolean =>
  ASKED_BY_NAME.has(scope) ? caller.scopes.includes(scope) : hasScope(caller.scopes, scope);

/** The tool error for a call the connection was not granted. */
export function missingScopeError(toolName: string, scope: string): CallToolResult {
  const what = OAUTH_SCOPES.find(s => s.name === scope)?.description ?? scope;
  return toolError(
    `This connection is missing the "${scope}" permission (${what}), which ${toolName} needs. ` +
      'Ask the person to reconnect OrangeCat and allow it, then try again.'
  );
}

export function absoluteUrl(path: string): string {
  return new URL(path, SITE_URL).toString();
}

export const adminDb = (): AnySupabaseClient => createAdminClient() as unknown as AnySupabaseClient;
