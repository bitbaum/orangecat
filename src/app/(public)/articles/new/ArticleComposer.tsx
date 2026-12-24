'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from '@/components/ui/Link';
import { ArrowLeft, Eye, PenLine } from 'lucide-react';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { ARTICLE_COPY, estimateReadingTime } from '@/config/articles';
import { ROUTES } from '@/config/routes';
import type { TimelineVisibility } from '@/types/timeline';
import type { ArticleResponseRef } from '@/services/articles/types';
import type { WritingFields } from '@/services/articles/stored';
import { handleArticleKeyDown } from '@/components/articles/article-keyboard-shortcuts';
import { useMarkdownTextarea } from '@/components/articles/useMarkdownTextarea';
import type { VisualEditorHandle } from '@/components/articles/useVisualEditor';
import { useArticleAutosave } from './useArticleAutosave';
import { useArticlePublish } from './useArticlePublish';
import { useAccountDrafts } from './useAccountDrafts';
import type { OpenedArticle } from './article-work';
import KeptWriting from './KeptWriting';
import DraftsPanel from './DraftsPanel';
import ArticlePreview from './ArticlePreview';
import ComposerEditor from './ComposerEditor';
import PublishBar from './PublishBar';
import { useBylinePrompt } from './BylineField';
import ImportNotice, { type ArticlePrefill } from './ImportNotice';
import RespondToBanner from './RespondToBanner';
import DraftStatusNotice from './DraftStatusNotice';
import { formatNumber } from '@/utils/locale';
import { useProjectWalls } from './useProjectWalls';
import { useArticleImages } from './useArticleImages';

/** What the edit page hands over: the author's draft, or their published article. */
export interface ArticleInitial extends OpenedArticle {
  /** The article this one answers; an edit has to hand it back or it is lost. */
  respondTo?: ArticleResponseRef;
}

export default function ArticleComposer({
  user,
  initial,
  prefill,
  projectParam = null,
  respondTo,
  responding = false,
}: {
  user: { id: string };
  initial?: ArticleInitial;
  prefill?: ArticlePrefill;
  /** `?project=` from a sister product's link: preselected when it is the writer's own. */
  projectParam?: string | null;
  /** Parent article when writing a response (`/articles/new?respondTo=<slug>`). */
  respondTo?: ArticleResponseRef;
  /** The page was opened to answer an article, which may still be loading. */
  responding?: boolean;
}) {
  const published = !!initial?.published;
  const start = initial?.current;
  const projectWalls = useProjectWalls(user.id, projectParam, !published);
  const byline = useBylinePrompt(!published);
  const [title, setTitle] = useState(start?.title ?? prefill?.title ?? '');
  const [excerpt, setExcerpt] = useState(start?.excerpt ?? prefill?.excerpt ?? '');
  const [coverImage, setCoverImage] = useState(start?.coverImage ?? prefill?.coverImage ?? '');
  const [body, setBody] = useState(start?.body ?? prefill?.body ?? '');
  const [visibility, setVisibility] = useState<TimelineVisibility>(start?.visibility ?? 'public');
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const [aiBusy, setAiBusy] = useState(false);

  const fields = { title, excerpt, coverImage, body, visibility };
  const setFields = useCallback((next: WritingFields) => {
    setTitle(next.title);
    setExcerpt(next.excerpt);
    setCoverImage(next.coverImage);
    setBody(next.body);
    setVisibility(next.visibility);
  }, []);
  const drafts = useArticleAutosave({
    ownerId: user.id,
    opened: initial,
    fields,
    setFields,
    respondTo: initial?.respondTo ?? respondTo,
    // Another piece of writing must not become the answer to this article.
    restoreLatest: !prefill && !responding,
  });
  const accountDrafts = useAccountDrafts(user.id);
  const { publishing, error, publish } = useArticlePublish({
    user,
    opened: initial,
    fields,
    projectIds: projectWalls.selected,
    byline,
    autosave: drafts,
  });

  const [prefillDraftId] = useState(drafts.draftId);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const visualRef = useRef<VisualEditorHandle>(null);
  const md = useMarkdownTextarea(bodyRef, body, setBody, visualRef);
  const images = useArticleImages({
    body,
    setBody,
    setCoverImage,
    bodyRef,
    visualRef,
    onWrite: () => setTab('write'),
  });
  const { imagePicker, setImagePicker } = images;

  // Coalesce auto-growth into one frame so long articles stay responsive.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      el.style.height = 'auto';
      const next = `${el.scrollHeight}px`;
      if (el.style.height !== next) {
        el.style.height = next;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [body, tab]);

  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;
  const readingTime = wordCount ? estimateReadingTime(body) : 0;
  const canPublish = title.trim().length > 0 && body.trim().length > 0 && !publishing && !aiBusy;

  const currentId = drafts.savedRef()?.id;
  const blank = !(title || body || excerpt || coverImage);

  /** Another draft in the editor starts at its text, not in a picker opened for the last one. */
  const thenWrite = (done: boolean) => {
    if (done) {
      setTab('write');
      setImagePicker(null);
    }
    return done;
  };

  return (
    <div
      className="min-h-screen bg-surface-page pt-8 pb-24 text-fg-primary [&_button]:min-h-11 [&_button]:min-w-11"
      onKeyDown={event => {
        // Save now, from any field, instead of the browser offering to save the page.
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
          event.preventDefault();
          void drafts.saveNow();
        }
      }}
    >
      <div className="mx-auto w-full max-w-[720px] px-5">
        <Link
          href={published && initial ? ROUTES.ARTICLE(initial.slug) : ROUTES.ARTICLES}
          onClick={event => {
            if (drafts.warnsBeforeLeaving() && !window.confirm(ARTICLE_COPY.save.leave)) {
              event.preventDefault();
            }
          }}
          className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm text-fg-secondary transition-colors hover:text-fg-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          {published ? 'Back to article' : ARTICLE_COPY.reader.back}
        </Link>

        <header className="mb-5">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-display text-fg-primary">
              {!initial
                ? ARTICLE_COPY.new.heading
                : published
                  ? ARTICLE_COPY.edit.heading
                  : ARTICLE_COPY.edit.draftHeading}
            </h1>
            {!initial && (
              <DraftsPanel
                onNew={() => thenWrite(drafts.startNewDraft())}
                hasOlderDrafts={drafts.hasOlderDrafts}
                onRecover={drafts.recoverOlderDrafts}
                restored={!blank}
                otherDrafts={drafts.deviceDrafts}
                accountDrafts={accountDrafts}
                currentId={currentId}
                onDiscard={() => {
                  const done = drafts.discardCurrentDraft();
                  return typeof done === 'boolean' ? thenWrite(done) : done.then(thenWrite);
                }}
                currentTitle={title}
                onLoad={draft => thenWrite(drafts.loadDraft(draft))}
                onDelete={drafts.deleteDeviceDraft}
              />
            )}
          </div>
          <p className="mt-1.5 text-sm text-fg-secondary">
            {!initial
              ? ARTICLE_COPY.new.subheading
              : published
                ? ARTICLE_COPY.edit.subheading
                : ARTICLE_COPY.edit.draftSubheading}
          </p>
        </header>

        {drafts.respondTo && !initial && <RespondToBanner target={drafts.respondTo} />}
        {prefill && !initial && drafts.draftId === prefillDraftId && (
          <ImportNotice host={prefill.host} />
        )}

        <KeptWriting
          latestDraft={!initial && blank && !currentId ? accountDrafts.drafts[0] : undefined}
          pending={drafts.pending}
          onDropPending={() => {
            if (window.confirm(ARTICLE_COPY.edit.dropConfirm)) {
              drafts.dropChanges();
            }
          }}
          hasOtherCopy={!!drafts.otherCopy}
          onTakeOther={drafts.takeOtherCopy}
          onDeleteOther={drafts.deleteOtherCopy}
        />

        {/* Stays in sight while writing: which view this is, and whether it is saved. */}
        <div className="sticky top-14 z-10 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 bg-surface-page py-2 sm:top-16">
          <SegmentedControl<'write' | 'preview'>
            label="Article view"
            value={tab}
            onChange={setTab}
            className="shrink-0"
            items={[
              { value: 'write', label: 'Write', icon: PenLine },
              { value: 'preview', label: 'Preview', icon: Eye },
            ]}
          />
          <DraftStatusNotice status={drafts.status} />
          {wordCount > 0 && (
            <span className="ml-auto text-right text-xs text-fg-tertiary">
              {formatNumber(wordCount)} {wordCount === 1 ? 'word' : 'words'} · {readingTime} min
              read
            </span>
          )}
        </div>

        <div hidden={tab !== 'write'}>
          <ComposerEditor
            draftKey={`${user.id}:${drafts.draftId}`}
            onApplied={() => setTab('write')}
            onBusyChange={setAiBusy}
            title={title}
            setTitle={setTitle}
            excerpt={excerpt}
            setExcerpt={setExcerpt}
            coverImage={coverImage}
            setCoverImage={setCoverImage}
            body={body}
            setBody={setBody}
            publishing={publishing}
            userId={user.id}
            md={md}
            bodyRef={bodyRef}
            visualRef={visualRef}
            imagePicker={imagePicker}
            setImagePicker={setImagePicker}
            onPickImage={images.pickImage}
            pictureIdeas={images.pictureIdea?.plan}
            onFindPicture={images.findPicture}
            onInsertChart={images.insertChart}
            onBodyKeyDown={event => handleArticleKeyDown(event, md)}
          />
        </div>
        {tab === 'preview' && (
          <ArticlePreview title={title} excerpt={excerpt} coverImage={coverImage} body={body} />
        )}

        {error && (
          <p className="mt-4 rounded-md border border-status-negative/25 bg-status-negative/10 px-3 py-2 text-sm text-status-negative">
            {error}
          </p>
        )}

        <PublishBar
          visibility={visibility}
          setVisibility={setVisibility}
          publishing={publishing}
          canPublish={canPublish}
          isEditing={published}
          onPublish={() => void publish()}
          projectWalls={published ? undefined : projectWalls}
          byline={published ? undefined : byline}
        />
      </div>
    </div>
  );
}
