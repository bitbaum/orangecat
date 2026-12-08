'use client';

import { Plus, Trash2, BarChart3, ChevronDown, Image as ImageIcon, Table2 } from 'lucide-react';
import { LongformChart } from '@/lib/longform/DeepBlock';
import type { RichBlock } from './rich-blocks';

interface RichBlockCardProps {
  block: Extract<RichBlock, { type: 'image' | 'stats' | 'chart' | 'deep' | 'hr' | 'raw' }>;
  disabled?: boolean;
  onChange: (next: RichBlock) => void;
  onPickImage?: () => void;
}

const inputCls =
  'min-h-11 w-full rounded-md border border-default bg-surface-page px-3 text-sm text-fg-primary placeholder:text-fg-tertiary focus:border-fg-primary focus:outline-none';

/**
 * Visual in-editor cards for structured article blocks: photos, stat strips,
 * live charts, collapsible "Under the hood" sections, dividers, and raw tables.
 */
export default function RichBlockCard({
  block,
  disabled,
  onChange,
  onPickImage,
}: RichBlockCardProps) {
  if (block.type === 'hr') {
    return (
      <div className="py-3">
        <hr className="border-subtle" />
      </div>
    );
  }

  if (block.type === 'image') {
    return (
      <figure className="space-y-2 rounded-lg border border-subtle bg-surface-raised/20 p-3">
        {block.src ? (
          // eslint-disable-next-line @next/next/no-img-element -- article photo may live on any host
          <img
            src={block.src}
            alt={block.alt}
            className="max-h-80 w-full rounded-md border border-subtle object-cover"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-default py-8 text-sm text-fg-secondary">
            <ImageIcon className="h-5 w-5" aria-hidden="true" />
            <span>No picture chosen yet.</span>
            {onPickImage && (
              <button
                type="button"
                disabled={disabled}
                onClick={onPickImage}
                className="min-h-11 rounded-md border border-default bg-surface-page px-3 text-sm font-medium text-fg-primary hover:bg-surface-raised"
              >
                Choose a picture
              </button>
            )}
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={block.caption ?? ''}
            disabled={disabled}
            onChange={e => onChange({ ...block, caption: e.target.value })}
            placeholder="Caption and photo credit (optional)"
            aria-label="Image caption"
            className={inputCls}
          />
          <input
            type="text"
            value={block.alt}
            disabled={disabled}
            onChange={e => onChange({ ...block, alt: e.target.value })}
            placeholder="Short description for screen readers"
            aria-label="Image description"
            className={inputCls}
          />
        </div>
      </figure>
    );
  }

  if (block.type === 'stats') {
    return (
      <div className="space-y-3 rounded-lg border border-subtle bg-surface-raised/20 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-fg-tertiary">
            Key numbers strip
          </span>
          {block.items.length < 4 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() =>
                onChange({ ...block, items: [...block.items, { value: '', label: '' }] })
              }
              className="inline-flex min-h-11 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-fg-secondary hover:bg-surface-raised hover:text-fg-primary"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add number
            </button>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {block.items.map((item, idx) => (
            <div
              key={idx}
              className="flex flex-col gap-1.5 rounded-md border border-subtle bg-surface-page p-2.5"
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={item.value}
                  disabled={disabled}
                  onChange={e => {
                    const next = block.items.map((row, j) =>
                      j === idx ? { ...row, value: e.target.value } : row
                    );
                    onChange({ ...block, items: next });
                  }}
                  placeholder="e.g. $288k"
                  aria-label={`Stat ${idx + 1} value`}
                  className="min-h-11 w-full rounded border border-subtle bg-transparent px-2.5 font-heading text-lg font-semibold text-fg-primary placeholder:text-fg-tertiary focus:border-fg-primary focus:outline-none"
                />
                {block.items.length > 1 && (
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Remove stat ${idx + 1}`}
                    onClick={() =>
                      onChange({ ...block, items: block.items.filter((_, j) => j !== idx) })
                    }
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-fg-tertiary hover:bg-surface-raised hover:text-status-negative"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <input
                type="text"
                value={item.label}
                disabled={disabled}
                onChange={e => {
                  const next = block.items.map((row, j) =>
                    j === idx ? { ...row, label: e.target.value } : row
                  );
                  onChange({ ...block, items: next });
                }}
                placeholder="What this number measures"
                aria-label={`Stat ${idx + 1} label`}
                className="min-h-11 w-full rounded border border-subtle bg-transparent px-2.5 text-xs text-fg-secondary placeholder:text-fg-tertiary focus:border-fg-primary focus:outline-none"
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (block.type === 'chart') {
    return (
      <div className="space-y-3 rounded-lg border border-subtle bg-surface-raised/20 p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-fg-tertiary">
          <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
          Live chart
        </div>
        <div className="rounded-md border border-subtle bg-surface-page p-3">
          <LongformChart source={block.source} showProblem />
        </div>
        <details className="rounded-md border border-subtle bg-surface-page px-3">
          <summary className="min-h-11 cursor-pointer py-2.5 text-xs font-medium text-fg-secondary">
            Edit chart data
          </summary>
          <div className="pb-3">
            <textarea
              value={block.source}
              disabled={disabled}
              rows={7}
              onChange={e => onChange({ ...block, source: e.target.value })}
              aria-label="Chart specification"
              className="w-full rounded-md border border-default bg-surface-page p-2.5 font-mono text-xs leading-5 text-fg-primary focus:border-fg-primary focus:outline-none"
            />
          </div>
        </details>
      </div>
    );
  }

  if (block.type === 'deep') {
    return (
      <div className="space-y-2 rounded-lg border border-subtle bg-surface-raised/20 p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-fg-tertiary">
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          Collapsible section (closed by default for readers)
        </div>
        <input
          type="text"
          value={block.title}
          disabled={disabled}
          onChange={e => onChange({ ...block, title: e.target.value })}
          placeholder="Under the hood: section title"
          aria-label="Collapsible section title"
          className={inputCls}
        />
        <textarea
          value={block.body}
          disabled={disabled}
          rows={4}
          onChange={e => onChange({ ...block, body: e.target.value })}
          placeholder="Details readers can open if they want the deeper mechanics…"
          aria-label="Collapsible section body"
          className="w-full rounded-md border border-default bg-surface-page p-3 text-sm leading-6 text-fg-primary placeholder:text-fg-tertiary focus:border-fg-primary focus:outline-none"
        />
      </div>
    );
  }

  // Raw table / mermaid / code / callout block — preserved losslessly
  return (
    <div className="space-y-2 rounded-lg border border-subtle bg-surface-raised/20 p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-fg-tertiary">
        <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
        Structured block (table / diagram / code)
      </div>
      <textarea
        value={block.markdown}
        disabled={disabled}
        rows={5}
        onChange={e => onChange({ ...block, markdown: e.target.value })}
        aria-label="Structured block source"
        className="w-full rounded-md border border-default bg-surface-page p-3 font-mono text-xs leading-5 text-fg-primary focus:border-fg-primary focus:outline-none"
      />
    </div>
  );
}
