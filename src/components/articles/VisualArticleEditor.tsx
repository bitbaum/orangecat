'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  createEmptyParagraph,
  createRichBlock,
  INSERT_BLOCK_OPTIONS,
  markdownToRichBlocks,
  richBlocksToMarkdown,
  type InsertBlockKind,
  type RichBlock,
} from './rich-blocks';
import EditableTextBlock from './EditableTextBlock';
import VisualEditorToolbar from './VisualEditorToolbar';
import RichBlockCard from './RichBlockCard';

interface VisualArticleEditorProps {
  markdown: string;
  onChange: (nextMarkdown: string) => void;
  disabled?: boolean;
  onRequestImage?: () => void;
}

/**
 * True visual (WYSIWYG) article editor backed by plain bip-kit Markdown.
 * Writers format visually, insert charts/stats/photos/folds with one tap or `/`,
 * and never have to touch Markdown syntax unless they switch to Markdown mode.
 */
export default function VisualArticleEditor({
  markdown,
  onChange,
  disabled,
  onRequestImage,
}: VisualArticleEditorProps) {
  const [blocks, setBlocks] = useState<RichBlock[]>(() => markdownToRichBlocks(markdown));
  const [activeId, setActiveId] = useState<string>(() => blocks[0]?.id ?? '');
  const [focusId, setFocusId] = useState<string | null>(null);
  const [insertMenuOpen, setInsertMenuOpen] = useState(false);
  const lastEmitted = useRef(markdown);

  useEffect(() => {
    if (markdown !== lastEmitted.current) {
      lastEmitted.current = markdown;
      const next = markdownToRichBlocks(markdown);
      setBlocks(next);
      setActiveId(next[0]?.id ?? '');
    }
  }, [markdown]);

  function commit(next: RichBlock[]) {
    const safe = next.length > 0 ? next : [createEmptyParagraph()];
    setBlocks(safe);
    const md = richBlocksToMarkdown(safe);
    lastEmitted.current = md;
    onChange(md);
  }

  const updateBlock = (id: string, nextBlock: RichBlock) =>
    commit(blocks.map(b => (b.id === id ? nextBlock : b)));

  function insertAfterActive(kind: InsertBlockKind) {
    const created = createRichBlock(kind);
    const idx = blocks.findIndex(b => b.id === activeId);
    const at = idx >= 0 ? idx + 1 : blocks.length;
    commit([...blocks.slice(0, at), created, ...blocks.slice(at)]);
    setActiveId(created.id);
    setFocusId(created.id);
    setInsertMenuOpen(false);
  }

  function moveBlock(id: string, delta: -1 | 1) {
    const idx = blocks.findIndex(b => b.id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= blocks.length) {
      return;
    }
    const next = [...blocks];
    [next[idx], next[target]] = [next[target], next[idx]];
    commit(next);
  }

  function removeBlock(id: string) {
    const idx = blocks.findIndex(b => b.id === id);
    const remaining = blocks.filter(b => b.id !== id);
    const safe = remaining.length > 0 ? remaining : [createEmptyParagraph()];
    const focusTarget = safe[Math.max(0, idx - 1)];
    commit(safe);
    if (focusTarget) {
      setActiveId(focusTarget.id);
      setFocusId(focusTarget.id);
    }
  }

  function applyInline(cmd: 'bold' | 'italic' | 'link') {
    if (cmd === 'link') {
      const url = window.prompt('Link URL (https://… or /path):');
      if (url && /^(https?:\/\/|\/(?!\/))/i.test(url.trim())) {
        document.execCommand('createLink', false, url.trim());
      }
      return;
    }
    document.execCommand(cmd);
  }

  return (
    <div className="rounded-md border border-default bg-surface-page">
      <VisualEditorToolbar
        disabled={disabled}
        onInline={applyInline}
        onInsert={insertAfterActive}
        onRequestImage={onRequestImage}
      />

      {insertMenuOpen && (
        <div
          role="menu"
          aria-label="Insert block"
          className="grid grid-cols-2 gap-1.5 border-b border-subtle bg-surface-raised/40 p-3 sm:grid-cols-4"
        >
          {INSERT_BLOCK_OPTIONS.map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              role="menuitem"
              onClick={() => insertAfterActive(kind)}
              className="min-h-11 rounded-md border border-subtle bg-surface-page px-2.5 text-left text-xs font-medium text-fg-primary hover:bg-surface-raised"
            >
              {label}
            </button>
          ))}
          {onRequestImage && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setInsertMenuOpen(false);
                onRequestImage();
              }}
              className="min-h-11 rounded-md border border-subtle bg-surface-page px-2.5 text-left text-xs font-medium text-fg-primary hover:bg-surface-raised"
            >
              Photo
            </button>
          )}
        </div>
      )}

      <div className="space-y-3 p-4 sm:p-5">
        {blocks.map((block, index) => {
          const isActive = block.id === activeId;
          return (
            <div
              key={block.id}
              onClick={() => setActiveId(block.id)}
              className={cn(
                'relative rounded-md transition-colors',
                isActive && blocks.length > 1 && 'bg-surface-raised/25 px-2 py-1'
              )}
            >
              {block.type === 'paragraph' ||
              block.type === 'h2' ||
              block.type === 'h3' ||
              block.type === 'blockquote' ||
              block.type === 'pullquote' ? (
                <EditableTextBlock
                  block={block}
                  disabled={disabled}
                  autoFocus={focusId === block.id}
                  onFocus={() => {
                    setActiveId(block.id);
                    if (focusId === block.id) {
                      setFocusId(null);
                    }
                  }}
                  onUpdate={text => updateBlock(block.id, { ...block, text })}
                  onEnter={() => insertAfterActive('paragraph')}
                  onBackspaceEmpty={() => blocks.length > 1 && removeBlock(block.id)}
                  onTransform={(kind, rest) => {
                    const created = createRichBlock(kind);
                    if ('text' in created) {
                      created.text = rest;
                    } else if (created.type === 'ul' || created.type === 'ol') {
                      created.items = [rest];
                    }
                    updateBlock(block.id, created);
                    setActiveId(created.id);
                    setFocusId(created.id);
                  }}
                  onSlash={() => setInsertMenuOpen(true)}
                  onPasteMarkdown={pasted => {
                    const parsed = markdownToRichBlocks(pasted);
                    commit([...blocks.slice(0, index), ...parsed, ...blocks.slice(index + 1)]);
                    const last = parsed[parsed.length - 1];
                    if (last) {
                      setActiveId(last.id);
                    }
                  }}
                />
              ) : block.type === 'ul' || block.type === 'ol' ? (
                <div className="space-y-1.5 pl-2">
                  {block.items.map((item, itemIdx) => (
                    <div key={itemIdx} className="flex items-start gap-2">
                      <span className="mt-2.5 w-5 shrink-0 text-right text-sm text-fg-tertiary">
                        {block.type === 'ol' ? `${itemIdx + 1}.` : '•'}
                      </span>
                      <input
                        type="text"
                        value={item}
                        disabled={disabled}
                        onFocus={() => setActiveId(block.id)}
                        onChange={e =>
                          updateBlock(block.id, {
                            ...block,
                            items: block.items.map((v, j) => (j === itemIdx ? e.target.value : v)),
                          })
                        }
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            updateBlock(block.id, {
                              ...block,
                              items: [
                                ...block.items.slice(0, itemIdx + 1),
                                '',
                                ...block.items.slice(itemIdx + 1),
                              ],
                            });
                          } else if (e.key === 'Backspace' && !item && block.items.length > 1) {
                            e.preventDefault();
                            updateBlock(block.id, {
                              ...block,
                              items: block.items.filter((_, j) => j !== itemIdx),
                            });
                          }
                        }}
                        placeholder="List item…"
                        aria-label={`List item ${itemIdx + 1}`}
                        className="min-h-11 w-full bg-transparent text-base text-fg-primary placeholder:text-fg-tertiary focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <RichBlockCard
                  block={block}
                  disabled={disabled}
                  onChange={next => updateBlock(block.id, next)}
                  onPickImage={onRequestImage}
                />
              )}

              {isActive && blocks.length > 1 && (
                <div className="mt-1 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    disabled={disabled || index === 0}
                    onClick={() => moveBlock(block.id, -1)}
                    aria-label="Move block up"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-fg-tertiary hover:bg-surface-raised hover:text-fg-primary disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || index === blocks.length - 1}
                    onClick={() => moveBlock(block.id, 1)}
                    aria-label="Move block down"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-fg-tertiary hover:bg-surface-raised hover:text-fg-primary disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => removeBlock(block.id)}
                    aria-label="Remove block"
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-md text-fg-tertiary hover:bg-surface-raised hover:text-status-negative"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        <button
          type="button"
          disabled={disabled}
          onClick={() => setInsertMenuOpen(v => !v)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm text-fg-secondary hover:bg-surface-raised hover:text-fg-primary"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add block
        </button>
      </div>
    </div>
  );
}
