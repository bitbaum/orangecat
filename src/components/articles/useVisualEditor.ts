'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  createEmptyParagraph,
  createRichBlock,
  inlineMarkdownToHtml,
  makeBlockId,
  markdownToRichBlocks,
  richBlocksToMarkdown,
  type InsertBlockKind,
  type RichBlock,
} from './rich-blocks';
import {
  convertBlock,
  insertBlocks,
  isListBlock,
  isTextBlock,
  isWaiting,
  joinItem,
  joinWithPrevious,
  neighbour,
  pasteBlocks,
  pasteItems,
  splitBlock,
  splitItem,
  typedShortcut,
  type BlockEdit,
  type CaretTarget,
  type ConvertKind,
} from './block-edits';
import { caretOffset, selectionWithin } from './caret';
import { selectionInMarkdown, type RememberedSelection } from './block-offsets';
import type { CaretRequest, EditableTextHandlers } from './EditableText';
import type { EditorSelection } from './useMarkdownTextarea';

/** What the composer around the visual editor can ask of it. */
export interface VisualEditorHandle {
  /** The writer's selection, or the end of the paragraph they were in, in the Markdown. */
  getSelection: () => EditorSelection;
  /** Put this under the paragraph the writer was in. */
  insertMarkdown: (markdown: string) => void;
}

interface Place {
  id: string;
  item?: number;
}

const editableAt = (node: Node | null) =>
  (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>('[data-block-id]') ??
  null;

const placeOf = (el: HTMLElement): Place => ({
  id: el.dataset.blockId ?? '',
  ...(el.dataset.item ? { item: Number(el.dataset.item) } : {}),
});

/**
 * The state behind the visual editor: the blocks, which one the writer is in,
 * and where the caret goes after an edit. The edits themselves are in
 * `block-edits.ts`. Stored text stays plain Markdown.
 */
export function useVisualEditor({
  markdown,
  onChange,
  rootRef,
  uploadPicture,
}: {
  markdown: string;
  onChange: (nextMarkdown: string) => void;
  rootRef: RefObject<HTMLElement | null>;
  /** Stores a pasted or dropped picture and gives back its address. */
  uploadPicture?: (file: File) => Promise<string>;
}) {
  const [blocks, setBlocks] = useState<RichBlock[]>(() => markdownToRichBlocks(markdown));
  const [active, setActive] = useState<Place | null>(null);
  const [request, setRequest] = useState<(Place & { caret: CaretRequest }) | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [link, setLink] = useState<{ current: string } | null>(null);
  const [pictures, setPictures] = useState<{ adding: number; error: string | null }>({
    adding: 0,
    error: null,
  });
  // The newest blocks, for work that finishes later than the render it began in.
  const latest = useRef(blocks);
  const lastEmitted = useRef(markdown);
  /** What was sent up and has not come back yet, oldest first. */
  const onItsWay = useRef<string[]>([]);
  const remembered = useRef<RememberedSelection | null>(null);
  const lastRange = useRef<Range | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Text that changed outside (Cat's suggestion, a restored draft): draw it
  // again, and stay at the same paragraph instead of jumping to the first.
  useEffect(() => {
    if (markdown === lastEmitted.current) {
      onItsWay.current = [];
      return;
    }
    // Our own words from a moment ago, while the writer typed on.
    const own = onItsWay.current.indexOf(markdown);
    if (own >= 0) {
      onItsWay.current.splice(0, own + 1);
      return;
    }
    onItsWay.current = [];
    lastEmitted.current = markdown;
    const before = latest.current;
    const next = markdownToRichBlocks(markdown);
    latest.current = next;
    remembered.current = null;
    setBlocks(next);
    setActive(place => {
      const index = place ? before.findIndex(b => b.id === place.id) : -1;
      return index < 0 ? null : { id: next[Math.min(index, next.length - 1)].id };
    });
  }, [markdown]);

  // Pressing a button elsewhere takes the selection away, so remember it.
  useEffect(() => {
    const remember = () => {
      const selection = window.getSelection();
      const el = editableAt(selection?.anchorNode ?? null);
      if (!selection?.rangeCount || !el || !rootRef.current?.contains(el)) {
        return;
      }
      const within = selectionWithin(el);
      if (within) {
        remembered.current = { ...placeOf(el), ...within };
        lastRange.current = selection.getRangeAt(0).cloneRange();
      }
    };
    document.addEventListener('selectionchange', remember);
    return () => document.removeEventListener('selectionchange', remember);
  }, [rootRef]);

  function commit(next: RichBlock[]) {
    const safe = next.length > 0 ? next : [createEmptyParagraph()];
    latest.current = safe;
    setBlocks(safe);
    const text = richBlocksToMarkdown(safe);
    lastEmitted.current = text;
    onItsWay.current.push(text);
    onChange(text);
  }

  function moveCaret({ id, item, at, column }: CaretTarget) {
    setActive({ id, item });
    setRequest({ id, item, caret: { at, column } });
  }

  function apply(edit: BlockEdit) {
    if (edit.blocks !== latest.current) {
      commit(edit.blocks);
    }
    if (edit.caret) {
      moveCaret(edit.caret);
    }
  }

  const replaceBlock = (next: RichBlock) =>
    commit(latest.current.map(b => (b.id === next.id ? next : b)));

  /** The block new things go under. A writer who has not clicked yet is at the end. */
  const activeId = () => active?.id ?? '';

  function insert(kind: InsertBlockKind) {
    setMenuOpen(false);
    apply(insertBlocks(latest.current, activeId(), [createRichBlock(kind)]));
  }

  function convert(kind: ConvertKind) {
    const last = latest.current[latest.current.length - 1];
    const place = active ?? (isWaiting(last) ? { id: last.id } : null);
    if (!place) {
      insert(kind);
      return;
    }
    const el = editableAt(document.activeElement);
    const at = el && placeOf(el).id === place.id ? caretOffset(el) : 'end';
    apply(convertBlock(latest.current, place.id, kind, { item: place.item, at }));
  }

  function typed(place: Place, text: string, caret: number) {
    const block = latest.current.find(b => b.id === place.id);
    if (isListBlock(block)) {
      replaceBlock({
        ...block,
        items: block.items.map((old, i) => (i === place.item ? text : old)),
      });
      return;
    }
    if (!isTextBlock(block)) {
      return;
    }
    const shortcut = block.type === 'paragraph' ? typedShortcut(text) : null;
    if (block.type === 'paragraph' && text === '/') {
      replaceBlock({ ...block, text: '' });
      setMenuOpen(true);
    } else if (shortcut?.kind === 'hr') {
      const below = createEmptyParagraph();
      apply({
        blocks: latest.current.flatMap(b =>
          b.id === block.id ? [createRichBlock('hr'), below] : [b]
        ),
        caret: { id: below.id, at: 'start' },
      });
    } else if (shortcut) {
      const trimmed = latest.current.map(b =>
        b.id === block.id ? { ...block, text: shortcut.rest } : b
      );
      apply(
        convertBlock(trimmed, block.id, shortcut.kind, {
          at: Math.max(0, caret - shortcut.typed),
        })
      );
    } else {
      replaceBlock({ ...block, text });
    }
  }

  async function addPictures(files: File[], under: string) {
    if (!uploadPicture || files.length === 0) {
      return;
    }
    let id = under;
    setPictures({ adding: files.length, error: null });
    for (const file of files) {
      try {
        const src = await uploadPicture(file);
        if (!alive.current) {
          // Another draft or the Markdown text is on the screen by now. What this
          // editor remembers is older, and would be written over it.
          return;
        }
        const picture: RichBlock = { id: makeBlockId(), type: 'image', src, alt: '' };
        commit(insertBlocks(latest.current, id, [picture]).blocks);
        id = picture.id;
      } catch (cause) {
        setPictures({
          adding: 0,
          error: cause instanceof Error ? cause.message : 'The picture could not be added.',
        });
        return;
      }
    }
    setPictures({ adding: 0, error: null });
  }

  function handlersFor(id: string, item?: number): EditableTextHandlers {
    const inList = item !== undefined;
    return {
      newest: () => {
        const block = latest.current.find(b => b.id === id);
        return isListBlock(block)
          ? block.items[item ?? -1]
          : isTextBlock(block)
            ? block.text
            : undefined;
      },
      onFocus: () => {
        setActive({ id, item });
        setRequest(null);
      },
      onText: (text, caret) => typed({ id, item }, text, caret),
      onEnter: (before, after) =>
        apply(
          inList
            ? splitItem(latest.current, id, item, before, after)
            : splitBlock(latest.current, id, before, after)
        ),
      onJoin: text =>
        apply(
          inList
            ? joinItem(latest.current, id, item, text)
            : joinWithPrevious(latest.current, id, text)
        ),
      onLeave: (direction, at, column) => {
        const next = neighbour(latest.current, id, item, direction);
        if (next) {
          moveCaret({ ...next, at, column });
        }
      },
      onPasteLines: (pasted, before, after) =>
        apply(
          inList
            ? pasteItems(latest.current, id, item, pasted, before, after)
            : pasteBlocks(latest.current, id, pasted, before, after)
        ),
      onPictures: files => void addPictures(files, id),
      onLink: openLink,
    };
  }

  /** Give the editor back the selection it had before a button or the link box took it. */
  function restoreSelection(): Range | null {
    const range = lastRange.current;
    const el = editableAt(range?.startContainer ?? null);
    if (!range || !el || !rootRef.current?.contains(el)) {
      return null;
    }
    el.focus();
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return range;
  }

  const linkAround = (range: Range | null) => {
    const node = range?.startContainer ?? null;
    return (node instanceof Element ? node : node?.parentElement)?.closest('a') ?? null;
  };

  function openLink() {
    setLink({ current: linkAround(lastRange.current)?.getAttribute('href') ?? '' });
  }

  function format(command: 'bold' | 'italic') {
    if (restoreSelection()) {
      document.execCommand(command);
    }
  }

  function setLinkAddress(address: string | null) {
    setLink(null);
    const range = restoreSelection();
    if (!range) {
      return;
    }
    const around = linkAround(range);
    if (around) {
      window.getSelection()?.selectAllChildren(around);
    }
    if (address === null) {
      document.execCommand('unlink');
    } else if (range.collapsed && !around) {
      // Nothing selected: the address itself becomes the words.
      document.execCommand('insertHTML', false, inlineMarkdownToHtml(`[${address}](${address})`));
    } else {
      document.execCommand('createLink', false, address);
    }
  }

  function moveBlock(id: string, delta: -1 | 1) {
    const next = [...latest.current];
    const index = next.findIndex(b => b.id === id);
    const target = index + delta;
    if (index >= 0 && target >= 0 && target < next.length) {
      [next[index], next[target]] = [next[target], next[index]];
      commit(next);
    }
  }

  function removeBlock(id: string) {
    const before = neighbour(latest.current, id, undefined, -1);
    const remaining = latest.current.filter(b => b.id !== id);
    const next = remaining.length > 0 ? remaining : [createEmptyParagraph()];
    apply({ blocks: next, caret: { ...(before ?? { id: next[0].id }), at: 'end' } });
  }

  const handle: VisualEditorHandle = {
    getSelection: () =>
      selectionInMarkdown(markdown, latest.current, activeId(), remembered.current),
    insertMarkdown: text =>
      apply(insertBlocks(latest.current, activeId(), markdownToRichBlocks(text))),
  };

  return {
    blocks,
    active,
    activeKind: blocks.find(b => b.id === active?.id)?.type,
    setActive,
    caretFor: (id: string, item?: number) =>
      request?.id === id && request.item === item ? request.caret : null,
    handlersFor,
    replaceBlock,
    insert,
    convert,
    format,
    link,
    openLink,
    closeLink: () => {
      setLink(null);
      restoreSelection();
    },
    setLinkAddress,
    menuOpen,
    setMenuOpen,
    moveBlock,
    removeBlock,
    pictures,
    addPictures,
    handle,
  };
}
