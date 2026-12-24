'use client';

import { useImperativeHandle, useRef, type Ref } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isListBlock, isTextBlock } from './block-edits';
import BlockControls from './BlockControls';
import { picturesIn } from './EditableText';
import InsertBlockMenu from './InsertBlockMenu';
import LinkBar from './LinkBar';
import RichBlockCard from './RichBlockCard';
import VisualEditorToolbar from './VisualEditorToolbar';
import WrittenBlock from './WrittenBlock';
import { useVisualEditor, type VisualEditorHandle } from './useVisualEditor';

/**
 * The visual article editor. Writers see the article the way readers will and
 * never touch Markdown, which is still what is stored.
 *
 * Written here and not taken from a library: no editor (Tiptap, Lexical,
 * ProseMirror, BlockNote) is installed, and the shared package owns the block
 * format but has no visual editing yet. Each line is its own editable surface,
 * and the keys that cross lines are handled in `block-edits.ts`.
 */
export default function VisualArticleEditor({
  markdown,
  onChange,
  disabled,
  onRequestImage,
  uploadPicture,
  handleRef,
}: {
  markdown: string;
  onChange: (nextMarkdown: string) => void;
  disabled?: boolean;
  onRequestImage?: () => void;
  uploadPicture?: (file: File) => Promise<string>;
  handleRef?: Ref<VisualEditorHandle>;
}) {
  const root = useRef<HTMLDivElement>(null);
  const editor = useVisualEditor({ markdown, onChange, rootRef: root, uploadPicture });
  const { blocks, active, handle } = editor;
  useImperativeHandle(handleRef, () => handle);

  return (
    <div
      ref={root}
      className="rounded-md border border-default bg-surface-page"
      onDragOver={e => {
        if (uploadPicture && e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDrop={e => {
        const files = picturesIn(e.dataTransfer);
        if (!uploadPicture || disabled || files.length === 0) {
          return;
        }
        e.preventDefault();
        const over = e.target instanceof Element ? e.target.closest('[data-block]') : null;
        void editor.addPictures(files, over?.getAttribute('data-block') ?? active?.id ?? '');
      }}
    >
      <VisualEditorToolbar
        disabled={disabled}
        current={editor.activeKind}
        onFormat={editor.format}
        onLink={editor.openLink}
        onConvert={editor.convert}
        onInsert={editor.insert}
        onRequestImage={onRequestImage}
      />
      {editor.link && (
        <LinkBar
          current={editor.link.current}
          onUse={editor.setLinkAddress}
          onRemove={() => editor.setLinkAddress(null)}
          onClose={editor.closeLink}
        />
      )}
      {editor.menuOpen && (
        <InsertBlockMenu
          onInsert={editor.insert}
          onPhoto={
            onRequestImage &&
            (() => {
              editor.setMenuOpen(false);
              onRequestImage();
            })
          }
        />
      )}

      <div className="space-y-3 p-4 sm:p-5">
        {blocks.map((block, index) => {
          const isActive = block.id === active?.id;
          const written = isTextBlock(block) || isListBlock(block);
          return (
            <div
              key={block.id}
              data-block={block.id}
              // Text says itself which line the caret is in, when it is focused.
              onClick={written ? undefined : () => editor.setActive({ id: block.id })}
              className={cn(
                'relative rounded-md transition-colors',
                isActive && blocks.length > 1 && 'bg-surface-raised/25 px-2 py-1'
              )}
            >
              {isTextBlock(block) || isListBlock(block) ? (
                <WrittenBlock
                  block={block}
                  disabled={disabled}
                  caretFor={editor.caretFor}
                  handlersFor={editor.handlersFor}
                />
              ) : (
                <RichBlockCard
                  block={block}
                  disabled={disabled}
                  onChange={editor.replaceBlock}
                  onPickImage={onRequestImage}
                />
              )}
              {isActive && blocks.length > 1 && (
                <BlockControls
                  disabled={disabled}
                  first={index === 0}
                  last={index === blocks.length - 1}
                  onMove={delta => editor.moveBlock(block.id, delta)}
                  onRemove={() => editor.removeBlock(block.id)}
                />
              )}
            </div>
          );
        })}

        {editor.pictures.adding > 0 && (
          <p role="status" className="mb-0 text-sm text-fg-secondary">
            Adding your picture…
          </p>
        )}
        {editor.pictures.error && (
          <p role="alert" className="mb-0 text-sm text-status-negative">
            The picture was not added. {editor.pictures.error}
          </p>
        )}

        <button
          type="button"
          disabled={disabled}
          onClick={() => editor.setMenuOpen(open => !open)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm text-fg-secondary hover:bg-surface-raised hover:text-fg-primary"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add block
        </button>
      </div>
    </div>
  );
}
