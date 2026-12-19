// @vitest-environment jsdom
import { it, expect, vi } from 'vitest';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import { PhotoChoices } from '@/components/ai-chat/ModernChatPanel/components/PhotoChoices';
import { catAnswer, catMessageFromRow } from '@/lib/chat/cat-messages';
import { isPhotoOnly, photoChoices } from '@/lib/chat/photo-choices';
import { photoIntent } from '@/services/cat/photo-intent';
import { CAT_HUB_COPY } from '@/config/cat-hub';

const photo = '<attached_image name="story.jpg" ref="u/cat/photo.jpg"/>';
const summary = '10-room villa in La Punt, 375 m², price on request.';
it('recognizes bare photos and supplies property choices even without model replies', () => {
  expect(isPhotoOnly(photo)).toBe(true);
  expect(isPhotoOnly(CAT_HUB_COPY.attachmentOnly + '\n\n' + photo)).toBe(true);
  expect(isPhotoOnly('Sell this ' + photo)).toBe(false);
  expect(isPhotoOnly(photo + '<attached_file name="x">hi</attached_file>')).toBe(false);
  const answer = catAnswer({ photoOnly: true, content: summary });
  expect(answer.photoOptions).toEqual([
    'Find the listing',
    'Explore financing',
    'Add to a wishlist',
  ]);
  expect(answer.replies).toEqual([]);
  expect(
    catMessageFromRow(
      { id: '2', created_at: '', role: 'assistant', content: summary },
      { id: '1', created_at: '', role: 'user', content: photo }
    ).photoOptions
  ).toEqual(answer.photoOptions);
  expect(catAnswer({ content: summary }).photoOptions).toBeUndefined();
});

it('routes the next request to draft and Loki guidance only once', () => {
  const history = [
    { role: 'user', content: photo },
    { role: 'assistant', content: summary },
    { role: 'user', content: 'Draft a fundraiser' },
  ];
  expect(photoIntent(history, false)).toContain('prefill_entity_form');
  expect(photoIntent(history, false)).toContain('send_task_to_loki');
  expect(photoIntent(history.slice(1), false)).toBeNull();
});

it('uses one menu for a villa even when Cat suggests overlapping actions', () => {
  expect(
    photoChoices(summary, [
      'Research this villa',
      'Look at financing',
      'Add to a wishlist',
      'Draft a fundraiser',
    ])
  ).toEqual(['Find the listing', 'Explore financing', 'Add to a wishlist']);
});

it('keeps other photo choices concise and does not repeat equivalent spelling', () => {
  expect(
    photoChoices('A menu', [
      'Translate the menu',
      'translate  the menu.',
      'Find vegetarian dishes',
      'Compare prices',
      'Find the restaurant',
    ])
  ).toEqual(['Translate the menu', 'Find vegetarian dishes', 'Compare prices']);
});

it('lets people change selections, focus the composer or submit one combined turn', async () => {
  const send = vi.fn().mockResolvedValue(true);
  const focus = vi.fn();
  render(<PhotoChoices choices={photoChoices(summary, [])} send={send} focus={focus} />);
  const click = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  click(/type a request/i);
  expect(focus).toHaveBeenCalledOnce();
  click(/Add to a wishlist/);
  click(/Find the listing/);
  click(/Add to a wishlist/);
  click(/Explore financing/);
  expect(send).not.toHaveBeenCalled();
  click(/Continue \(2\)/);
  await waitFor(() =>
    expect(send).toHaveBeenCalledExactlyOnceWith('Find the listing\nExplore financing')
  );
});
