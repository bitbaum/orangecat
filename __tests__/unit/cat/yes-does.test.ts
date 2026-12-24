/**
 * What a person is told a yes does. It is written by code: no action may be
 * without its line, and what a bot put into the request is only ever quoted.
 */
import { describe, expect, it } from 'vitest';
import { CAT_ACTIONS } from '@/config/cat-actions';
import { answersInOutsideWords, hasYesLine, yesDoes } from '@/services/cat/yes-does';

const ALL = [...Object.keys(CAT_ACTIONS), 'take_todos'];

describe('what a yes does', () => {
  it('is written down for every action there is', () => {
    expect(ALL.filter(id => !hasYesLine(id))).toEqual([]);
  });

  it('is a sentence even when the action was given nothing', () => {
    for (const id of ALL) {
      const { sentence } = yesDoes(id, null);
      expect(sentence, id).toMatch(/[.?"]$/);
      expect(sentence, id).not.toMatch(/undefined|null|NaN|\[object/);
    }
  });

  it.each([
    'send_message',
    'reply_to_message',
    'comment_on_post',
    'request_introduction',
    'publish_entity',
    'send_payment',
    'fund_project',
    'book_service',
    'invite_to_organization',
    'build_site',
  ])('%s reaches other people', id => {
    expect(yesDoes(id, {}).reachesOthers).toBe(true);
  });

  it('knows a draft from something everyone sees', () => {
    expect(yesDoes('create_event', { title: 'Winter concert' })).toEqual({
      sentence: 'Makes the event "Winter concert" as a draft. Nobody else sees it.',
      reachesOthers: false,
    });
    expect(yesDoes('create_event', { title: 'Winter concert', publish: true })).toMatchObject({
      reachesOthers: true,
    });
    expect(yesDoes('post_to_timeline', { visibility: 'private' }).reachesOthers).toBe(false);
  });

  it('shows the very words of a message, on one line', () => {
    const { sentence } = yesDoes('send_message', { recipient: '@ana', content: 'Hello\nAna' });
    expect(sentence).toBe('Sends this message to "@ana": "Hello Ana"');
  });

  it('never repeats what could open a wallet', () => {
    const secret = 'nostr+walletconnect://abc?secret=deadbeef';
    expect(yesDoes('connect_wallet', { wallet_string: secret }).sentence).not.toContain('deadbeef');
  });

  it('says when a yes also allows more of the same', () => {
    expect(yesDoes('create_task', { title: 'A' }, { alsoAllows: true }).sentence).toContain(
      'It may also ask you for things like this from now on.'
    );
  });

  it('treats an action nobody described as one that reaches others', () => {
    expect(yesDoes('something_new', {}).reachesOthers).toBe(true);
    expect(answersInOutsideWords('something_new')).toBe(true);
    expect(answersInOutsideWords('gmail_read')).toBe(true);
    expect(answersInOutsideWords('create_task')).toBe(false);
  });
});
