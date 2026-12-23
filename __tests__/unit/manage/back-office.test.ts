/** Who gets into /manage, and what an Inbox row says about a message. */
import { managerIn, roleInTeam } from '@/lib/manage/access';
import { toInboxItem, type FeedbackRow } from '@/lib/manage/data';

const none = {};
const owner = { OWNER_EMAILS: 'owner@example.org' };
const person = (id: string, email: string, confirmed = true) => ({
  id,
  email,
  email_confirmed_at: confirmed ? '2026-12-01T00:00:00Z' : null,
});
const group = {
  members: [
    { userId: 'a', name: 'A', email: null, role: 'admin' as const },
    { userId: 's', name: 'S', email: null, role: 'staff' as const },
  ],
};

describe('who runs OrangeCat', () => {
  it('nobody, when nothing is configured', () => {
    expect(managerIn(person('x', 'owner@example.org'), null, none)).toBeNull();
    expect(managerIn(null, group, owner)).toBeNull();
  });

  it('the named owner, only by a confirmed address', () => {
    expect(managerIn(person('o', 'owner@example.org'), null, owner)).toEqual({
      userId: 'o',
      role: 'admin',
    });
    expect(managerIn(person('o', 'owner@example.org', false), null, owner)).toBeNull();
  });

  it('the team: founder and admins run it, members work in it, nobody else', () => {
    expect(managerIn(person('a', 'a@example.org'), group, none)?.role).toBe('admin');
    expect(managerIn(person('s', 's@example.org'), group, none)?.role).toBe('staff');
    expect(managerIn(person('z', 'z@example.org'), group, none)).toBeNull();
    expect(['founder', 'admin', 'member', 'guest', null].map(roleInTeam)).toEqual([
      'admin',
      'admin',
      'staff',
      null,
      null,
    ]);
  });
});

describe('a message in the Inbox', () => {
  const row: FeedbackRow = {
    id: '1',
    created_at: '2026-12-01T00:00:00Z',
    message: 'Where is my wallet?',
    kind: 'question',
    email: null,
    page_path: '/wallets',
    cat_answer: null,
    status: 'new',
  };

  it('waits until a person has read it, whatever the Cat answered', () => {
    expect(toInboxItem(row)).toMatchObject({ from: 'A visitor', kind: 'Question', done: false });
    expect(toInboxItem({ ...row, status: 'answered', cat_answer: 'On your page.' }).done).toBe(
      false
    );
    expect(toInboxItem({ ...row, status: 'resolved' }).done).toBe(true);
  });

  it('offers to write only to somebody who left an address, and keeps it out of the subject line', () => {
    expect(toInboxItem(row).act).toBeUndefined();
    expect(toInboxItem({ ...row, email: 'a@b.ch?bcc=x@y.z' }).act?.href).toBe(
      'mailto:a%40b.ch%3Fbcc%3Dx%40y.z?subject=Your%20message%20to%20OrangeCat'
    );
  });
});
