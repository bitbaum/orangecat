'use client';

import { useState, type RefObject } from 'react';
import { Code2, ImagePlus, Sparkles } from 'lucide-react';
import { SpeakButton } from '@/components/ui/SpeakButton';
import Textarea from '@/components/ui/Textarea';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { COMPONENT_STYLES } from '@/config/design-system';
import { cn } from '@/lib/utils';
import { ARTICLE_COPY, ARTICLE_LIMITS } from '@/config/articles';
import MarkdownToolbar from '@/components/articles/MarkdownToolbar';
import VisualArticleEditor from '@/components/articles/VisualArticleEditor';
import type { useMarkdownTextarea } from '@/components/articles/useMarkdownTextarea';
import type { VisualEditorHandle } from '@/components/articles/useVisualEditor';
import { uploadInlinePicture } from '@/services/articles/inline-picture';
import ArticlePile from '@/components/articles/ArticlePile';
import ArticleWritingTools from '@/components/articles/ArticleWritingTools';
import CoverImageUpload from '@/components/articles/CoverImageUpload';
import ImageSuggestPicker from '@/components/images/ImageSuggestPicker';
import type { StockImage } from '@/services/images/types';
import type { ArticleMediaPlan } from '@/services/cat/writing-types';

/**
 * AI-first: an empty article leads with "Write with Cat" (throw everything in,
 * Cat writes it); title, cover and body follow for typing it yourself. The
 * cover is one row until it is chosen (search, generate or upload, in one
 * picker); the summary stays folded. Pictures and charts go into the text
 * from the toolbar.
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
  visualRef,
  imagePicker,
  setImagePicker,
  onPickImage,
  onBodyKeyDown,
  onApplied,
  draftKey,
  onBusyChange,
  pictureIdeas,
  onFindPicture,
  onInsertChart,
}: {
  /** Cat's picture idea, when the picker was opened from it. */
  pictureIdeas?: ArticleMediaPlan;
  onFindPicture: (target: 'cover' | 'inline', plan: ArticleMediaPlan) => void;
  onInsertChart: () => void;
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
  visualRef: RefObject<VisualEditorHandle | null>;
  imagePicker: null | 'cover' | 'inline';
  setImagePicker: (v: null | 'cover' | 'inline') => void;
  onPickImage: (img: StockImage) => void;
  onBodyKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
}) {
  const empty = !title.trim() && !body.trim();
  const [editorMode, setEditorMode] = useState<'visual' | 'markdown'>('visual');
  /** Where the cursor was, not at the end: the writer may be in the middle of the text. */
  const addSpoken = (words: string) => {
    if (visualRef.current) {
      visualRef.current.insertMarkdown(words);
      return;
    }
    const { end } = md.getSelection();
    md.insertAtCursor(end > 0 && !/\s/.test(body[end - 1] ?? ' ') ? ` ${words}` : words);
  };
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
      <Textarea
        multiline={false}
        value={title}
        onValueChange={setTitle}
        label="Title"
        placeholder={ARTICLE_COPY.new.titlePlaceholder}
        maxLength={ARTICLE_LIMITS.title}
        disabled={publishing}
        className="[&_input]:!text-xl [&_input]:!font-semibold"
      />
      <div className="space-y-2">
        {coverImage ? (
          <CoverImageUpload
            value={coverImage}
            onChange={setCoverImage}
            userId={userId}
            disabled={publishing}
            onSuggest={() => setImagePicker(imagePicker === 'cover' ? null : 'cover')}
          />
        ) : (
          imagePicker !== 'cover' && (
            <button
              type="button"
              disabled={publishing}
              onClick={() => setImagePicker('cover')}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-dashed border-default px-3 text-sm font-medium text-fg-primary transition-colors hover:bg-surface-raised disabled:opacity-50"
            >
              <ImagePlus className="h-4 w-4 text-fg-secondary" aria-hidden="true" />
              Add a cover picture
            </button>
          )
        )}
        {imagePicker === 'cover' && (
          <ImageSuggestPicker
            title={title}
            body={body}
            heading="Choose a cover picture"
            ideas={pictureIdeas}
            onPick={onPickImage}
            onClose={() => setImagePicker(null)}
          />
        )}
      </div>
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
          onFindPicture={onFindPicture}
        />
        {imagePicker === 'inline' && (
          <div className="mb-2">
            <ImageSuggestPicker
              title={title}
              body={body}
              heading="Insert a picture"
              ideas={pictureIdeas}
              onPick={onPickImage}
              onClose={() => setImagePicker(null)}
            />
          </div>
        )}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className={COMPONENT_STYLES.field.label}>Article body</span>
          <div className="flex items-center gap-2">
            <SpeakButton copy={ARTICLE_COPY.new.voice} disabled={publishing} onSpoken={addSpoken} />
            <SegmentedControl<'visual' | 'markdown'>
              label="Editor mode"
              value={editorMode}
              onChange={setEditorMode}
              items={[
                { value: 'visual', label: 'Visual', icon: Sparkles },
                { value: 'markdown', label: 'Markdown', icon: Code2 },
              ]}
            />
          </div>
        </div>
        {editorMode === 'visual' ? (
          <VisualArticleEditor
            key={draftKey}
            markdown={body}
            onChange={setBody}
            disabled={publishing}
            handleRef={visualRef}
            uploadPicture={file => uploadInlinePicture(userId, file)}
            onRequestImage={() => setImagePicker(imagePicker === 'inline' ? null : 'inline')}
          />
        ) : (
          <>
            <MarkdownToolbar
              actions={md}
              disabled={publishing}
              onImage={() => setImagePicker(imagePicker === 'inline' ? null : 'inline')}
              onChart={onInsertChart}
            />
            <textarea
              id="article-body"
              ref={bodyRef}
              value={body}
              onChange={e => setBody(e.target.value)}
              onKeyDown={onBodyKeyDown}
              placeholder={ARTICLE_COPY.new.bodyPlaceholder}
              rows={6}
              maxLength={ARTICLE_LIMITS.body}
              disabled={publishing}
              aria-label="Article body"
              className={cn(
                COMPONENT_STYLES.field.control,
                'flex min-h-20 resize-none overflow-hidden rounded-t-none px-3 py-2 font-sans text-base leading-7'
              )}
            />
          </>
        )}
      </div>
      <details className="rounded-md border border-default px-3" open={!!excerpt}>
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Summary (optional)
        </summary>
        <div className="pb-3">
          <Textarea
            value={excerpt}
            onChange={e => setExcerpt(e.target.value)}
            placeholder={ARTICLE_COPY.new.excerptPlaceholder}
            maxLength={ARTICLE_LIMITS.excerpt}
            disabled={publishing}
            rows={2}
            label="Summary"
            aria-label="Excerpt"
          />
        </div>
      </details>
    </div>
  );
}
