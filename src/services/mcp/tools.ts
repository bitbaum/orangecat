/**
 * The tools OrangeCat's MCP server offers — what an AI app (claude.ai, ChatGPT,
 * Claude Code, Cursor) can do for the person who connected it.
 *
 * The to-dos, the calendar, the bots and what waits for a yes are in planner/;
 * what is here reads and writes the public side. Every tool reuses the code
 * path its /api/v1 twin runs — search through searchPlatform, writes through
 * the v1 handlers themselves (see v1Bridge.ts) — so MCP never becomes a second
 * implementation of a business rule.
 *
 * Descriptions are written for a MODEL deciding whether to call the tool: when
 * it applies, what it needs, what comes back. Each tool names the one scope it
 * needs; a call without it answers with a tool error that says which, so the
 * model can tell the person to reconnect with more access instead of guessing.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ENTITY_TYPES, getEntityMetadata, type EntityType } from '@/config/entity-registry';
import { EXTERNAL_PUBLISHABLE_EVENT_TYPES, externalPublishSchema } from '@/config/external-publish';
import {
  PUBLIC_API_BASE,
  PUBLIC_API_INTEGRATION_ENDPOINTS,
  publicApiEndpoint,
} from '@/config/public-api';
import { ROUTES } from '@/config/routes';
import { OAUTH_SCOPES } from '@/lib/oauth/config';
import { projectSchema } from '@/lib/validation/projects';
import { webUrl } from '@/lib/validation/base';
import { EVENT_TYPES, EVENT_STATUSES } from '@/config/events';
import { projectContentSchema } from '@/domain/projects/content-fields';
import { ownedProjectsFilter } from '@/domain/projects/service';
import { searchPlatform, SEARCH_TYPES } from '@/services/cat/platform-search';
import { POST as createProjectV1 } from '@/app/api/v1/projects/route';
import { PATCH as updateProjectV1 } from '@/app/api/v1/projects/[id]/route';
import { POST as createEventV1 } from '@/app/api/v1/events/route';
import { PATCH as updateEventV1 } from '@/app/api/v1/events/[id]/route';
import { POST as uploadMediaV1 } from '@/app/api/v1/media/route';
import { POST as createProfileClaimV1 } from '@/app/api/v1/profile-claims/route';
import { POST as publishTimelineV1 } from '@/app/api/v1/timeline/publish/route';
import type { McpCaller } from './auth';
import { PLANNER_TOOLS } from './planner';
import { absoluteUrl, adminDb, ok, toolError, type McpTool } from './tool';
import { callV1, describeV1Failure, type V1Handler } from './v1Bridge';

// ── orangecat_my_entities: which types can be listed ─────────────────────────

/**
 * Entity types a connection can list: those with a `${type}.read` scope that
 * are owned by actor. Derived, so granting a new read scope is all it takes to
 * open a type up here.
 */
export const READABLE_ENTITY_TYPES = ENTITY_TYPES.filter(
  t =>
    OAUTH_SCOPES.some(s => s.name === `${t}.read`) &&
    getEntityMetadata(t).userIdField === 'actor_id'
) as [EntityType, ...EntityType[]];

function ownershipFilter(type: EntityType, caller: McpCaller): string {
  // Projects have the one legacy nuance (pre-actor rows keyed by creator) and
  // their own SSOT for it; every other actor-owned type is a plain match.
  return type === 'project'
    ? ownedProjectsFilter(caller.actorId, caller.userId)
    : `${getEntityMetadata(type).userIdField}.eq.${caller.actorId}`;
}

// ── The tools ────────────────────────────────────────────────────────────────

const projectInput = projectSchema.pick({
  title: true,
  description: true,
  goal_amount: true,
  currency: true,
  funding_purpose: true,
  category: true,
  tags: true,
  website_url: true,
  source_url: true,
  status: true,
}).shape;

const projectResult = (project: Record<string, unknown>) => {
  const meta = getEntityMetadata('project');
  return {
    id: project.id,
    title: project.title,
    status: project.status,
    url: meta.detailPath ? absoluteUrl(meta.detailPath(String(project.id))) : null,
  };
};

const updateProjectTool: McpTool = {
  name: 'orangecat_update_project',
  title: 'Change an OrangeCat project',
  description:
    'Changes the text, links and pictures of a project the signed-in person owns; send only what changes, the rest stays as it is. An empty string clears an optional field. Use it to correct a description, say where the work stands now (work_status), set the website or the source, or publish and unpublish (status). It cannot change the goal, the currency, payment addresses, the owner or whether the project stands on the profile: the person does that on OrangeCat. A public project changes for everyone at once, so show the person the new text and get their yes before calling. Needs the project id (orangecat_my_entities lists them).',
  scope: 'project.write',
  inputSchema: {
    project_id: z.string().uuid().describe('The id of the project to change.'),
    ...projectContentSchema.shape,
    status: projectSchema.shape.status.describe(
      'draft takes it offline, active publishes it. Leave it out to keep the status.'
    ),
  },
  readOnly: false,
  async run(args, { caller, request }) {
    const { project_id: projectId, ...given } = args;
    const changes = Object.fromEntries(
      Object.entries(given).filter(([, value]) => value !== undefined)
    );
    const result = await callV1(updateProjectV1 as unknown as V1Handler, {
      origin: request,
      path: `${publicApiEndpoint('project')}/${String(projectId)}`,
      bearer: caller.bearer,
      body: changes,
      method: 'PATCH',
      ctx: { params: Promise.resolve({ id: String(projectId) }) },
    });
    if (result.status !== 200) {
      return toolError(`The project was not changed. ${describeV1Failure(result)}`);
    }
    const project = (result.body?.data ?? {}) as Record<string, unknown>;
    const fields = (project.changed_fields as string[] | undefined) ?? [];
    return ok(
      fields.length > 0
        ? `Updated project "${String(project.title)}": ${fields.join(', ')}.`
        : `Project "${String(project.title)}" already stood that way.`,
      { ...projectResult(project), changed_fields: fields }
    );
  },
};

const timelinePath =
  PUBLIC_API_INTEGRATION_ENDPOINTS.find(e => e.name === 'timeline.publish')?.endpoint ?? '';

// ── Events: create, change, picture ──────────────────────────────────────────

const url = webUrl({ max: 2000 });
/** The fields an event takes, as a model sees them. The v1 handlers validate for real. */
const eventFields = {
  title: z.string().min(3).max(100).describe('The event name, 3–100 characters.'),
  description: z.string().max(2000).describe('What it is, for the public page.'),
  event_type: z.enum(EVENT_TYPES.map(t => t.value) as [string, ...string[]]),
  start_date: z
    .string()
    .describe(
      'When it starts, as the clock at the venue shows it: "2026-12-05T20:00". Leave off any UTC offset; the timezone field says which clock.'
    ),
  end_date: z.string().describe('When it ends, same format as start_date.'),
  timezone: z
    .string()
    .max(50)
    .default('Europe/Zurich')
    .describe('IANA zone of the VENUE clock, e.g. Europe/Zurich (the default).'),
  venue_name: z.string().max(200),
  venue_address: z.string().max(500),
  venue_city: z.string().max(100),
  venue_country: z.string().max(100),
  is_online: z.boolean(),
  online_url: url,
  is_free: z.boolean().describe('True for free entry. A paid event also needs ticket_price.'),
  ticket_price: z.number().positive().describe('Ticket price in `currency`.'),
  currency: z.string().length(3).describe('ISO code, e.g. CHF.'),
  max_attendees: z.number().int().positive(),
  music_genres: z.array(z.string().max(40)).max(8),
  vibe: z.string().max(200),
  banner_url: url.describe('Cover picture: a URL from orangecat_upload_image, or any https URL.'),
  thumbnail_url: url,
  images: z.array(url).max(12).describe('Gallery pictures.'),
  status: z
    .enum(EVENT_STATUSES)
    .describe('draft (default, nobody sees it) or published. Say which one you used.'),
};

const eventResult = (event: Record<string, unknown>) => ({
  id: event.id,
  title: event.title,
  status: event.status,
  start_date: event.start_date,
  timezone: event.timezone,
  url: absoluteUrl(ROUTES.EVENTS.VIEW(String(event.id))),
});

const createEventTool: McpTool = {
  name: 'orangecat_create_event',
  title: 'Create an OrangeCat event',
  description:
    'Creates an event owned by the signed-in person. Times are the clock at the venue ("2026-12-05T20:00") with a timezone (default Europe/Zurich). It is a DRAFT unless status "published" is given, so nothing is public until then; say so when you report back. A paid event needs ticket_price and is_free false. Upload a picture first with orangecat_upload_image and pass its URL as banner_url. Confirm the details with the person before calling.',
  scope: 'event.write',
  inputSchema: {
    ...Object.fromEntries(Object.entries(eventFields).map(([k, v]) => [k, v.optional()])),
    title: eventFields.title,
    start_date: eventFields.start_date,
    timezone: eventFields.timezone,
    is_free: eventFields.is_free.default(true),
    event_type: eventFields.event_type.default('meetup'),
    status: eventFields.status.default('draft'),
  },
  readOnly: false,
  async run(args, { caller, request }) {
    const result = await callV1(createEventV1 as V1Handler, {
      origin: request,
      path: publicApiEndpoint('event'),
      bearer: caller.bearer,
      body: { timezone: 'Europe/Zurich', ...args },
    });
    if (result.status !== 201) {
      return toolError(`The event was not created. ${describeV1Failure(result)}`);
    }
    const event = (result.body?.data ?? {}) as Record<string, unknown>;
    return ok(
      `Created event "${String(event.title)}" (${String(event.status)}).`,
      eventResult(event)
    );
  },
};

const updateEventTool: McpTool = {
  name: 'orangecat_update_event',
  title: 'Change an OrangeCat event',
  description:
    'Changes fields of an event the signed-in person manages; send only what changes. Times are venue-local as in orangecat_create_event. Use it to fix a time, set the banner, publish (status "published") or add pictures. Needs the event id, which orangecat_create_event returned.',
  scope: 'event.write',
  inputSchema: {
    event_id: z.string().uuid().describe('The id of the event to change.'),
    ...Object.fromEntries(
      Object.entries(eventFields).map(([k, v]) => [
        k,
        k === 'timezone' ? z.string().max(50).optional() : v.optional(),
      ])
    ),
  },
  readOnly: false,
  async run(args, { caller, request }) {
    const { event_id: eventId, ...changes } = args;
    const result = await callV1(updateEventV1 as unknown as V1Handler, {
      origin: request,
      path: `${publicApiEndpoint('event')}/${String(eventId)}`,
      bearer: caller.bearer,
      body: changes,
      method: 'PATCH',
      ctx: { params: Promise.resolve({ id: String(eventId) }) },
    });
    if (result.status !== 200) {
      return toolError(`The event was not changed. ${describeV1Failure(result)}`);
    }
    const event = (result.body?.data ?? {}) as Record<string, unknown>;
    return ok(`Updated event "${String(event.title)}".`, eventResult(event));
  },
};

const uploadImageTool: McpTool = {
  name: 'orangecat_upload_image',
  title: 'Upload a picture for an event',
  description:
    'Uploads one picture (JPEG, PNG, WebP or GIF, up to 5 MB) and returns a public URL to use as an event banner_url, thumbnail_url or in images. Send the file as base64 in content_base64. The type is read from the bytes. Free: it uses the same storage as the web upload.',
  scope: 'event.write',
  inputSchema: {
    content_base64: z.string().min(1).describe('The picture file, base64-encoded.'),
    content_type: z
      .string()
      .max(100)
      .optional()
      .describe('e.g. image/png; checked against the bytes.'),
  },
  readOnly: false,
  async run(args, { caller, request }) {
    const result = await callV1(uploadMediaV1 as V1Handler, {
      origin: request,
      path: `${PUBLIC_API_BASE}/media`,
      bearer: caller.bearer,
      body: args,
    });
    if (result.status !== 201) {
      return toolError(`The picture was not uploaded. ${describeV1Failure(result)}`);
    }
    const data = (result.body?.data ?? {}) as Record<string, unknown>;
    return ok('Uploaded the picture.', {
      url: data.url,
      content_type: data.content_type,
      bytes: data.bytes,
    });
  },
};

const createProfileForPersonTool: McpTool = {
  name: 'orangecat_create_profile_for_person',
  title: 'Make a profile for someone who is not on OrangeCat yet',
  description:
    'Makes a profile for a person who has no account ("my friend JD, he will claim it later") and returns the link they claim it with. This is a profile claim, not a linked identity. Nothing is sent to anyone: no email, no notification. Tell the person using this connection to send the claimUrl to their friend themselves. A short display name like "JD" is fine. The actorId can be named as the owner of things made for that person.',
  scope: 'identity.write',
  inputSchema: {
    name: z.string().min(1).max(100).describe('Their display name, e.g. "JD".'),
    bio: z.string().max(1000).optional().describe('A line about them, optional.'),
    suggested_username: z
      .string()
      .max(30)
      .optional()
      .describe('The username to offer them when they claim it, optional.'),
  },
  readOnly: false,
  async run(args, { caller, request }) {
    const result = await callV1(createProfileClaimV1 as unknown as V1Handler, {
      origin: request,
      path: `${PUBLIC_API_BASE}/profile-claims`,
      bearer: caller.bearer,
      body: args,
    });
    if (result.status !== 201) {
      return toolError(`The profile was not made. ${describeV1Failure(result)}`);
    }
    const data = (result.body?.data ?? {}) as Record<string, unknown>;
    return ok(
      `Made a profile for ${String(args.name)}. Send them the claimUrl yourself; nothing was sent.`,
      { claimUrl: data.claimUrl, actorId: data.actorId, slug: data.slug }
    );
  },
};

export const MCP_TOOLS: readonly McpTool[] = [
  {
    name: 'orangecat_whoami',
    title: 'Who am I on OrangeCat',
    description:
      'Returns the OrangeCat identity this connection acts as — actor id, username, display name, profile link — and the permissions (scopes) it was granted. Call this first when you need to know whose account you are working in, or before a write to check the permission is there.',
    scope: null,
    inputSchema: {},
    readOnly: true,
    async run(_args, { caller }) {
      const db = adminDb();
      const [{ data: actor }, { data: profile }] = await Promise.all([
        db
          .from(DATABASE_TABLES.ACTORS)
          .select('id, actor_type, display_name, slug')
          .eq('id', caller.actorId)
          .maybeSingle(),
        db
          .from(DATABASE_TABLES.PROFILES)
          .select('username, name')
          .eq('id', caller.userId)
          .maybeSingle(),
      ]);
      const username = (profile?.username as string | null) ?? null;
      const data = {
        actor_id: caller.actorId,
        actor_type: (actor?.actor_type as string | null) ?? null,
        username,
        name: (profile?.name as string | null) ?? (actor?.display_name as string | null) ?? null,
        profile_url: username ? absoluteUrl(ROUTES.PROFILES.VIEW(username)) : null,
        scopes: caller.scopes,
        connected_via: caller.source === 'oidc' ? 'OrangeCat sign-in' : 'integration key',
      };
      return ok(`Signed in to OrangeCat as ${data.name ?? username ?? caller.actorId}.`, data);
    },
  },
  {
    name: 'orangecat_search',
    title: 'Search OrangeCat',
    description:
      "Searches everything public on OrangeCat by meaning — people, projects, products, services, events and causes. Use it to find who offers something, what is being funded, or whether something already exists. Returns up to 5 matches per type with a title, a short description and a link. Only public listings are searched; it never sees anyone's drafts.",
    scope: null,
    inputSchema: {
      query: z.string().min(2).max(300).describe('What to look for, in plain words.'),
      type: z.enum(SEARCH_TYPES).default('all').describe('Narrow to one kind of result, or "all".'),
    },
    readOnly: true,
    async run(args) {
      const query = String(args.query).trim();
      const type = args.type as (typeof SEARCH_TYPES)[number];
      const results = await searchPlatform(adminDb(), query, type);
      const data = {
        query,
        type,
        results: results.map(r => ({ ...r, url: absoluteUrl(r.url) })),
      };
      return ok(`${results.length} result(s) for "${query}".`, data);
    },
  },
  {
    name: 'orangecat_my_entities',
    title: 'List my OrangeCat entities',
    description: `Lists the signed-in person's own OrangeCat entities of one type, newest first, including drafts — for example their projects. Use it to find the id of a project before posting an update to it, or to answer "what am I running on OrangeCat?". Listable types: ${READABLE_ENTITY_TYPES.join(', ')}.`,
    scope: `${READABLE_ENTITY_TYPES[0]}.read`,
    scopeFor: args => `${String(args.type ?? READABLE_ENTITY_TYPES[0])}.read`,
    inputSchema: {
      type: z
        .enum(READABLE_ENTITY_TYPES)
        .default(READABLE_ENTITY_TYPES[0])
        .describe('Which kind of entity to list.'),
      limit: z.number().int().min(1).max(50).default(20).describe('How many to return.'),
    },
    readOnly: true,
    async run(args, { caller }) {
      const type = args.type as EntityType;
      const meta = getEntityMetadata(type);
      const titleColumn = meta.titleColumn ?? 'title';
      const { data, error } = await adminDb()
        .from(meta.tableName)
        .select(`id, ${titleColumn}, status, created_at`)
        .or(ownershipFilter(type, caller))
        .order('created_at', { ascending: false })
        .limit(Number(args.limit));
      if (error) {
        return toolError(`Could not list ${meta.namePlural.toLowerCase()}: ${error.message}`);
      }
      const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
      const items = rows.map(row => ({
        id: row.id as string,
        title: (row[titleColumn] as string | null) ?? null,
        status: (row.status as string | null) ?? null,
        created_at: row.created_at as string,
        url: meta.detailPath ? absoluteUrl(meta.detailPath(String(row.id))) : null,
      }));
      return ok(`${items.length} ${meta.namePlural.toLowerCase()}.`, { type, items });
    },
  },
  {
    name: 'orangecat_create_project',
    title: 'Create an OrangeCat project',
    description:
      'Creates a project on OrangeCat for the signed-in person — a defined outcome people can fund, with a goal and a purpose. It is created as a DRAFT unless status "active" is given, so nothing is public until the person publishes it; say so when you report back. goal_amount is the goal in the given currency (default CHF) and may have decimals, e.g. 0.5 with currency BTC. Confirm the title and description with the person before calling.',
    scope: 'project.write',
    inputSchema: projectInput,
    readOnly: false,
    async run(args, { caller, request }) {
      const result = await callV1(createProjectV1 as V1Handler, {
        origin: request,
        path: publicApiEndpoint('project'),
        bearer: caller.bearer,
        body: args,
      });
      if (result.status !== 201) {
        return toolError(`The project was not created. ${describeV1Failure(result)}`);
      }
      const project = (result.body?.data ?? {}) as Record<string, unknown>;
      return ok(
        `Created project "${String(project.title)}" (${String(project.status)}).`,
        projectResult(project)
      );
    },
  },
  updateProjectTool,
  {
    name: 'orangecat_post_update',
    title: 'Post a project update',
    description:
      "Posts an update to one of the person's own OrangeCat projects; it appears on the project's wall, marked as posted via an AI app. Use it when the person asks to share progress, a milestone, or that something shipped. Needs the project id (orangecat_my_entities lists them). Public by default.",
    scope: 'timeline.write',
    inputSchema: {
      project_id: z.string().uuid().describe('The id of a project the person owns.'),
      title: externalPublishSchema.shape.title.describe('One line: what happened.'),
      description: externalPublishSchema.shape.description.describe('Optional detail.'),
      event_type: z
        .enum(EXTERNAL_PUBLISHABLE_EVENT_TYPES)
        .default('project_updated')
        .describe('project_updated for general progress; the others mark a milestone.'),
      visibility: externalPublishSchema.shape.visibility.describe(
        'public (default), followers, or private.'
      ),
    },
    readOnly: false,
    async run(args, { caller, request }) {
      const result = await callV1(publishTimelineV1 as V1Handler, {
        origin: request,
        path: timelinePath,
        bearer: caller.bearer,
        body: {
          source: 'ai_app',
          // One post per call: an AI app has no event spine of its own to
          // dedupe against, so every call is a new event.
          external_id: randomUUID(),
          subject_type: 'project',
          subject_id: args.project_id,
          title: args.title,
          description: args.description,
          event_type: args.event_type,
          visibility: args.visibility,
        },
      });
      if (result.status !== 201 && result.status !== 200) {
        return toolError(`The update was not posted. ${describeV1Failure(result)}`);
      }
      const data = (result.body?.data ?? {}) as Record<string, unknown>;
      return ok('Posted the update to the project wall.', {
        id: data.id,
        project_id: args.project_id,
      });
    },
  },
  createEventTool,
  updateEventTool,
  uploadImageTool,
  createProfileForPersonTool,
  ...PLANNER_TOOLS,
];
