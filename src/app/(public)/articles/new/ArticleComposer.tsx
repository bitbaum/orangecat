'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from '@/components/ui/Link';
import { ArrowLeft, Eye, PenLine } from 'lucide-react';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { ARTICLE_COPY, estimateReadingTime } from '@/config/articles';
import { ROUTES } from '@/config/routes';
import { publishArticle } from '@/services/articles/create';
import { updateArticle } from '@/services/articles/update';
import type { TimelineVisibility } from '@/types/timeline';
import type { ArticleResponseRef } from '@/services/articles/types';
import { type LocalArticleDraft } from '@/services/articles/local-drafts';
import { handleArticleKeyDown } from '@/components/articles/article-keyboard-shortcuts';
import { useMarkdownTextarea } from '@/components/articles/useMarkdownTextarea';
import type { VisualEditorHandle } from '@/components/articles/useVisualEditor';
import { useLocalArticleDrafts } from './useLocalArticleDrafts';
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

/** Existing article passed when the composer is opened in edit mode. */
export interface ArticleInitial {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverImage?: string;
  body: string;
  visibility: TimelineVisibility;
  /** The article this one answers; an edit has to hand it back or it is lost. */
  respondTo?: ArticleResponseRef;
}

export default function ArticleComposer({
  user,
  initial,
  prefill,
  projectParam = null,
  respondTo,
}: {
  user: { id: string };
  initial?: ArticleInitial;
  prefill?: ArticlePrefill;
  /** `?project=` from a sister product's link: preselected when it is the writer's own. */
  projectParam?: string | null;
  /** Parent article when writing a response (`/articles/new?respondTo=<slug>`). */
  respondTo?: ArticleResponseRef;
}) {
  const router = useRouter();
  const isEditing = !!initial;
  const projectWalls = useProjectWalls(user.id, projectParam, !isEditing);
  const byline = useBylinePrompt(!isEditing);
  const [title, setTitle] = useState(initial?.title ?? prefill?.title ?? '');
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? prefill?.excerpt ?? '');
  const [coverImage, setCoverImage] = useState(initial?.coverImage ?? prefill?.coverImage ?? '');
  const [body, setBody] = useState(initial?.body ?? prefill?.body ?? '');
  const [visibility, setVisibility] = useState<TimelineVisibility>(initial?.visibility ?? 'public');
  const [tab, setTab] = useState<'write' | 'preview'>('write');
  const [publishing, setPublishing] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const drafts = useLocalArticleDrafts(
    user.id,
    isEditing,
    { title, excerpt, coverImage, body, visibility },
    { setTitle, setExcerpt, setCoverImage, setBody, setVisibility },
    { restoreLatest: !prefill }
  );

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

  function loadDraft(draft: LocalArticleDraft) {
    if (!drafts.loadDraft(draft)) {
      return false;
    }
    setTab('write');
    setImagePicker(null);
    return true;
  }

  async function handlePublish() {
    if (!canPublish) {
      return;
    }
    setPublishing(true);
    setError(null);
    const payload = {
      title,
      body,
      excerpt: excerpt || undefined,
      coverImage: coverImage || undefined,
      visibility,
    };

    if (initial) {
      const result = await updateArticle(
        { id: initial.id, slug: initial.slug },
        { ...payload, respondTo: initial.respondTo }
      );
      if (!result.success) {
        setError(result.error);
        setPublishing(false);
        return;
      }
      router.push(ROUTES.ARTICLE(initial.slug));
      router.refresh();
      return;
    }

    const bylineError = await byline.save();
    if (bylineError) {
      setError(bylineError);
      setPublishing(false);
      return;
    }
    const result = await publishArticle(user, {
      ...payload,
      projectIds: projectWalls.selected,
      ...(respondTo ? { respondTo } : {}),
    });
    if (!result.success) {
      setError(result.error);
      setPublishing(false);
      return;
    }
    drafts.completeDraft();
    router.push(ROUTES.ARTICLE(result.slug));
  }

  return (
    <div
      className="min-h-screen bg-surface-page pt-8 pb-24 text-fg-primary [&_button]:min-h-11 [&_button]:min-w-11"
      onKeyDown={event => {
        // Save now, from any field, instead of the browser offering to save the page.
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
          event.preventDefault();
          drafts.flushDraftNow();
        }
      }}
    >
      <div className="mx-auto w-full max-w-[720px] px-5">
        <Link
          href={isEditing ? ROUTES.ARTICLE(initial!.slug) : ROUTES.ARTICLES}
          className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm text-fg-secondary transition-colors hover:text-fg-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          {isEditing ? 'Back to article' : ARTICLE_COPY.reader.back}
        </Link>

        <header className="mb-5">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-display text-fg-primary">
              {isEditing ? ARTICLE_COPY.edit.heading : ARTICLE_COPY.new.heading}
            </h1>
            {!isEditing && (
              <DraftsPanel
                onNew={() => {
                  const ok = drafts.startNewDraft();
                  if (ok) {
                    setTab('write');
                    setImagePicker(null);
                  }
                  return ok;
                }}
                hasOlderDrafts={drafts.hasOlderDrafts}
                onRecover={drafts.recoverOlderDrafts}
                restored={drafts.restored}
                otherDrafts={drafts.otherDrafts}
                onDiscard={() => {
                  const ok = drafts.discardCurrentDraft();
                  if (ok) {
                    setTab('write');
                    setImagePicker(null);
                  }
                  return ok;
                }}
                currentTitle={title}
                hasCurrentDraft={!!(title || body || excerpt || coverImage)}
                onLoad={loadDraft}
                onDelete={drafts.deleteOtherDraft}
              />
            )}
          </div>
          <p className="mt-1.5 text-sm text-fg-secondary">
            {isEditing ? ARTICLE_COPY.edit.subheading : ARTICLE_COPY.new.subheading}
          </p>
        </header>

        {respondTo && !isEditing && <RespondToBanner target={respondTo} />}
        {prefill && !isEditing && drafts.draftId === prefillDraftId && (
          <ImportNotice host={prefill.host} />
        )}

        {/* Write / Preview tabs */}
        <div className="mb-3 flex items-center gap-2">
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
          {wordCount > 0 && (
            <span className="ml-auto text-right text-xs text-fg-tertiary">
              {formatNumber(wordCount)} {wordCount === 1 ? 'word' : 'words'} · {readingTime} min
              read
            </span>
          )}
        </div>

        <div hidden={tab !== 'write'}>
          <ComposerEditor
            draftKey={`${user.id}:${initial?.id ?? drafts.draftId}`}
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

        {!isEditing && <DraftStatusNotice status={drafts.saveStatus} />}

        <PublishBar
          visibility={visibility}
          setVisibility={setVisibility}
          publishing={publishing}
          canPublish={canPublish}
          isEditing={isEditing}
          onPublish={handlePublish}
          projectWalls={isEditing ? undefined : projectWalls}
          byline={isEditing ? undefined : byline}
        />
      </div>
    </div>
  );
}
