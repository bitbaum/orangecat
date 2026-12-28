/**
 * The rows of Catbot's list: the Cat, the person's own bots, their groups,
 * the fleet's bots and the people they write to, as one list, newest first.
 */

import { CAT_AGENT } from '@/config/cat-hub';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';
import { Face, GroupFaces } from './CompanionFace';
import { PeopleFaces } from './PersonFace';
import type { PeopleChat } from './usePeopleChats';
import type { TalkHomeData, TalkTarget } from './types';

export interface Row {
  key: string;
  href: string;
  target: TalkTarget;
  title: string;
  job: string | null;
  preview: string | null;
  at: string | null;
  face: (size: number) => React.ReactNode;
  /** Stays at the top whatever was said last: the one bot that can act here. */
  pinned?: boolean;
  /** Messages not read yet (people write when you are not looking). */
  unread?: number;
}

/** The OrangeCat app icon, the Cat's face in the list. */
const CAT_MARK = '/icons/icon-192.png';

export function rowsFor(
  home: TalkHomeData,
  fleetPreviews: Record<string, string | null>,
  people: readonly PeopleChat[] = []
): Row[] {
  const rows: Row[] = [
    {
      key: 'cat',
      href: ROUTES.AI_ASSISTANTS.TALK_CAT,
      target: { kind: 'cat' },
      title: CAT_AGENT.name,
      job: COMPANION_COPY.talk.cat.job,
      preview: COMPANION_COPY.talk.cat.preview,
      at: null,
      face: size => <Face name={CAT_AGENT.name} avatarUrl={CAT_MARK} size={size} />,
      pinned: true,
    },
  ];
  for (const c of home.companions) {
    rows.push({
      key: `c:${c.id}`,
      href: ROUTES.AI_ASSISTANTS.TALK_WITH(c.id),
      target: { kind: 'companion', id: c.id },
      title: c.title,
      job: c.description,
      preview: c.preview,
      at: c.lastAt,
      face: size => <Face name={c.title} avatarUrl={c.avatarUrl} size={size} />,
    });
  }
  for (const r of home.rooms) {
    rows.push({
      key: `r:${r.id}`,
      href: ROUTES.AI_ASSISTANTS.TALK_ROOM(r.id),
      target: { kind: 'room', id: r.id },
      title: r.title,
      job: null,
      preview: r.preview ?? COMPANION_COPY.talk.groupLine(r.members.length),
      at: r.lastMessageAt ?? r.createdAt,
      face: size => <GroupFaces members={r.members} avatarUrl={r.avatarUrl} size={size} />,
    });
  }
  for (const b of home.fleet.bots) {
    rows.push({
      key: `f:${b.slug}`,
      href: ROUTES.AI_ASSISTANTS.TALK_FLEET(b.slug),
      target: { kind: 'fleet', slug: b.slug },
      title: b.name,
      job: b.job,
      preview: fleetPreviews[b.slug] ?? null,
      at: null,
      face: size => <Face name={b.name} avatarUrl={b.mark} size={size} />,
    });
  }
  for (const p of people) {
    rows.push({
      key: `p:${p.id}`,
      href: ROUTES.AI_ASSISTANTS.TALK_PEOPLE(p.id),
      target: { kind: 'people', id: p.id },
      title: p.title,
      job: null,
      preview: p.preview,
      at: p.at,
      face: size => <PeopleFaces faces={p.faces} size={size} />,
      unread: p.unread,
    });
  }
  return rows.sort((a, b) => {
    if (a.pinned !== b.pinned) {
      return a.pinned ? -1 : 1;
    }
    if (a.at && b.at) {
      return b.at.localeCompare(a.at);
    }
    return a.at ? -1 : b.at ? 1 : 0;
  });
}
