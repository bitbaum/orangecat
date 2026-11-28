'use client';

import type { RefObject } from 'react';
import Input from '@/components/ui/Input';
import Textarea from '@/components/ui/Textarea';
import { COMPONENT_STYLES } from '@/config/design-system';
import { cn } from '@/lib/utils';
import { ARTICLE_COPY, ARTICLE_LIMITS } from '@/config/articles';
import MarkdownToolbar from '@/components/articles/MarkdownToolbar';
import type { useMarkdownTextarea } from '@/components/articles/useMarkdownTextarea';
import ArticlePile from '@/components/articles/ArticlePile';
import ArticleWritingTools from '@/components/articles/ArticleWritingTools';
import CoverImageUpload from '@/components/articles/CoverImageUpload';
import ImageSuggestPicker from '@/components/images/ImageSuggestPicker';
import type { StockImage } from '@/services/images/types';

/**
 * AI-first: an empty article leads with "Write with Cat" (throw everything in,
 * Cat writes it); title and body follow for typing it yourself. Optional
 * metadata and AI tools stay available below.
 */
export default function ComposerEditor({
  title,
  setTitle,
  excerpt,
  setExcerpt,
  coverImage,
  setCoverImage,
  body,
  setBody,
  publishing,
  userId,
  md,
  bodyRef,
  imagePicker,
  setImagePicker,
  onPickImage,
  onBodyKeyDown,
  onApplied,
  draftKey,
  onBusyChange,
}: {
  onApplied: () => void;
  draftKey: string;
  onBusyChange: (busy: boolean) => void;
  title: string;
  setTitle: (v: string) => void;
  excerpt: string;
  setExcerpt: (v: string) => void;
  coverImage: string;
  setCoverImage: (v: string) => void;
  body: string;
  setBody: (v: string) => void;
  publishing: boolean;
  userId: string;
  md: ReturnType<typeof useMarkdownTextarea>;
  bodyRef: RefObject<HTMLTextAreaElement | null>;
  imagePicker: null | 'cover' | 'inline';
  setImagePicker: (v: null | 'cover' | 'inline') => void;
  onPickImage: (img: StockImage) => void;
  onBodyKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
}) {
  const empty = !title.trim() && !body.trim();
  return (
    <div className="space-y-4">
      {empty && !publishing && (
        <ArticlePile
          userId={userId}
          onComposed={article => {
            setTitle(article.title);
            setBody(article.body);
            if (article.excerpt) {
              setExcerpt(article.excerpt);
            }
            onApplied();
          }}
        />
      )}
      <Input
        value={title}
        onChange={e => setTitle(e.target.value)}
        label="Title"
        placeholder={ARTICLE_COPY.new.titlePlaceholder}
        maxLength={ARTICLE_LIMITS.title}
        aria-label="Article title"
        className="min-h-12 !text-xl !font-semibold"
      />
      <div>
        <ArticleWritingTools
          key={draftKey}
          md={md}
          title={title}
          body={body}
          excerpt={excerpt}
          setTitle={setTitle}
          setBody={setBody}
          setExcerpt={setExcerpt}
          disabled={publishing}
          bodyRef={bodyRef}
          onApplied={onApplied}
          onBusyChange={onBusyChange}
          onInsertImage={() => setImagePicker(imagePicker === 'inline' ? null : 'inline')}
        />
        {imagePicker === 'inline' && (
          <div className="mb-2">
            <ImageSuggestPicker
              title={title}
              body={body}
              heading="Insert an image"
              onPick={onPickImage}
              onClose={() => setImagePicker(null)}
            />
          </div>
        )}
        <MarkdownToolbar actions={md} disabled={publishing} />
        {/* The article body stays a plain markdown text area: the toolbar edits
            it through bodyRef, and the article editor is @bitbaum/writingkit's
            job (it brings its own microphone), not chatkit's DictationField. */}
        <label htmlFor="article-body" className={COMPONENT_STYLES.field.label}>
          Article body
        </label>
        <textarea
          id="article-body"
          ref={bodyRef}
          value={body}
          onChange={e => setBody(e.target.value)}
          onKeyDown={onBodyKeyDown}
          placeholder={ARTICLE_COPY.new.bodyPlaceholder}
          rows={6}
          maxLength={ARTICLE_LIMITS.body}
          aria-label="Article body"
          className={cn(
            COMPONENT_STYLES.field.control,
            'flex min-h-20 resize-none overflow-hidden rounded-t-none px-3 py-2 font-sans text-base leading-7'
          )}
        />
      </div>
      <details
        className="rounded-md border border-default px-3"
        open={!!coverImage || imagePicker === 'cover'}
      >
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Summary and cover image (optional)
        </summary>
        <div className="space-y-4 pb-3">
          <Textarea
            value={excerpt}
            onChange={e => setExcerpt(e.target.value)}
            placeholder={ARTICLE_COPY.new.excerptPlaceholder}
            maxLength={ARTICLE_LIMITS.excerpt}
            rows={2}
            label="Summary"
            aria-label="Excerpt"
          />
          <CoverImageUpload
            value={coverImage}
            onChange={setCoverImage}
            userId={userId}
            disabled={publishing}
            onSuggest={() => setImagePicker(imagePicker === 'cover' ? null : 'cover')}
          />
          {imagePicker === 'cover' && (
            <ImageSuggestPicker
              title={title}
              body={body}
              heading="Choose a cover image"
              onPick={onPickImage}
              onClose={() => setImagePicker(null)}
            />
          )}
        </div>
      </details>
    </div>
  );
}
