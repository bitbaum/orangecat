// @vitest-environment jsdom
/**
 * Found 2026-11-20 publishing the first bitbaum article: with "Only me" chosen the
 * button still said "Publish", which promises readers the article never gets.
 */
import { render, screen } from '@testing-library/react';
import PublishBar from '@/app/(public)/articles/new/PublishBar';
import { ARTICLE_COPY } from '@/config/articles';

const bar = (visibility: 'public' | 'followers' | 'private') =>
  render(
    <PublishBar
      visibility={visibility}
      setVisibility={() => {}}
      publishing={false}
      canPublish
      isEditing={false}
      onPublish={() => {}}
    />
  );

it('says Publish when someone else can read it', () => {
  bar('public');
  expect(screen.getByRole('button', { name: ARTICLE_COPY.new.publish })).toBeTruthy();
});

it('does not say Publish when only the writer can read it', () => {
  bar('private');
  expect(screen.queryByRole('button', { name: ARTICLE_COPY.new.publish })).toBeNull();
  expect(screen.getByRole('button', { name: ARTICLE_COPY.new.savePrivately })).toBeTruthy();
});
