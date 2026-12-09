'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from '@/components/ui/Link';
import { Check, Copy, FileDown, FileText, Share2 } from 'lucide-react';
import { SITE_URL } from '@/config/brand';
import { shareIntentUrl } from '@/config/share';
import { saveArticleHandoff } from '@/services/articles/handoff';
import { Markdown } from '@bitbaum/chatkit/react';
import Button from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { CREATIVE_FORMS, type CreativeForm } from '@/domain/creative/brief';
import {
  studioFileName,
  studioWorkToMarkdown,
  studioWorkVersion,
  type StudioWork,
} from '@/domain/creative/works';
import { IMAGE_PROMPT_LIMITS } from '@/config/images';
import { ROUTES } from '@/config/routes';
import { MusicPlayer } from './MusicPlayer';
import { SaveToThings } from './SaveToThings';
import type { CreativeStudioState } from './useCreativeStudio';

function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One work: read it, hear it, take it with you, change it, or try another form. */
export function WorkView({ studio, work }: { studio: CreativeStudioState; work: StudioWork }) {
  const router = useRouter();
  const { busy, revision, setRevision, imagePrompt, setImagePrompt } = studio;
  const [copied, setCopied] = useState(false);
  const version = studioWorkVersion(studio.works, work);
  const otherForms = (Object.keys(CREATIVE_FORMS) as CreativeForm[]).filter(f => f !== work.form);

  async function copy() {
    try {
      await navigator.clipboard.writeText(studioWorkToMarkdown(work));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard refused: the download below still works.
    }
  }

  return (
    <article className="rounded-lg border border-default bg-surface-base p-5 sm:p-6">
      <p className="mb-0 text-xs text-fg-tertiary">
        {CREATIVE_FORMS[work.form].label}
        {version > 1 ? ` · version ${version}` : ''} · {work.source}
      </p>
      <h2 className="mt-3 font-heading text-2xl font-semibold">{work.draft.title}</h2>
      {/* pre-line: a haiku's three lines stay three lines. Markdown keeps a
          single newline inside the paragraph, and plain CSS collapses it. */}
      <div className="mt-5 [&_.ck-md_p]:whitespace-pre-line">
        <Markdown text={work.draft.text} />
      </div>
      {work.draft.score && <MusicPlayer draft={work.draft} />}
      {work.form === 'image' && (
        <div className="mt-5 space-y-3">
          <Textarea
            label="Image prompt"
            rows={4}
            maxLength={IMAGE_PROMPT_LIMITS.max}
            value={imagePrompt}
            onValueChange={setImagePrompt}
            disabled={busy}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy || imagePrompt.trim().length < IMAGE_PROMPT_LIMITS.min}
            onClick={() => void studio.generateImage()}
          >
            Generate the image
          </Button>
          <p className="mb-0 text-sm text-fg-secondary">
            Uses your own image-provider key from{' '}
            <Link href={ROUTES.SETTINGS_AI} className="underline">
              AI settings
            </Link>
            . The image is stored at a public address.
          </p>
          {work.image && (
            <Markdown
              text={
                '```chat_ui\n' +
                JSON.stringify({
                  type: 'gallery',
                  title: work.draft.title,
                  images: [{ src: work.image, alt: work.draft.title }],
                }) +
                '\n```'
              }
            />
          )}
        </div>
      )}
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={() => void copy()}>
          {copied ? (
            <Check className="mr-2 h-4 w-4" aria-hidden="true" />
          ) : (
            <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
          )}
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            downloadText(`${studioFileName(work.draft.title)}.md`, studioWorkToMarkdown(work))
          }
        >
          <FileDown className="mr-2 h-4 w-4" aria-hidden="true" />
          Download
        </Button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            saveArticleHandoff({
              title: work.draft.title,
              body: work.draft.text,
              coverImage: work.image ?? undefined,
              source: 'studio',
            });
            router.push(`${ROUTES.ARTICLES_NEW}?handoff=1`);
          }}
        >
          <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
          As article
        </Button>
        <Link
          href={shareIntentUrl(SITE_URL, {
            url: `${SITE_URL}${ROUTES.STUDIO}`,
            title: work.draft.title,
            text: `${work.draft.title}\n\n${work.draft.text.slice(0, 280)}`,
          })}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-default bg-surface-page px-4 text-sm font-medium text-fg-primary transition-colors hover:bg-surface-raised"
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
          Post to wall
        </Link>
      </div>
      <SaveToThings work={work} onSaved={id => studio.markSaved(work.id, id)} />
      <div className="mt-6 border-t border-default pt-5">
        <Textarea
          label="What would you change?"
          rows={2}
          maxLength={1000}
          value={revision}
          onValueChange={setRevision}
          placeholder="Less polished. More like a memory. Leave the ending open."
          disabled={busy}
        />
        <Button
          type="button"
          className="mt-3"
          disabled={busy || !revision.trim()}
          onClick={studio.revise}
        >
          Revise
        </Button>
        <p className="mt-2 mb-0 text-sm text-fg-tertiary">
          The revision is a new version. This one stays in your works.
        </p>
      </div>
      <div className="mt-6 border-t border-default pt-5">
        <p className="mb-0 font-medium">Try the same feeling as</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {otherForms.map(f => (
            <Button
              key={f}
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11 justify-start border border-default"
              disabled={busy}
              onClick={() => studio.reinterpret(f)}
            >
              {CREATIVE_FORMS[f].label}
            </Button>
          ))}
        </div>
      </div>
    </article>
  );
}
