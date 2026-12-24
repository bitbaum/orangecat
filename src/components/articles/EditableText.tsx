'use client';

import { useEffect, useLayoutEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { inlineMarkdownToHtml } from './rich-blocks';
import {
  blockMarkdown,
  caretAtEdge,
  caretColumn,
  caretOffset,
  caretOnEdgeLine,
  placeCaret,
  splitAtCaret,
  type CaretPlace,
} from './caret';

/** Where the caret has to go. A new object asks again, even for the same place. */
export interface CaretRequest {
  at: CaretPlace;
  column?: number;
}

/** What a key press in one editable line asks of the editor around it. */
export interface EditableTextHandlers {
  /** What this line says now, which can be newer than the text it was drawn with. */
  newest: () => string | undefined;
  onFocus: () => void;
  /** `caret` counts the characters before the caret, for the `## ` shortcuts. */
  onText: (markdown: string, caret: number) => void;
  onEnter: (before: string, after: string) => void;
  onJoin: (text: string) => void;
  onLeave: (direction: -1 | 1, at: CaretPlace, column?: number) => void;
  onPasteLines: (pasted: string, before: string, after: string) => void;
  onPictures: (files: File[]) => void;
  onLink: () => void;
}

export function picturesIn(data: DataTransfer | null): File[] {
  return Array.from(data?.files ?? []).filter(file => file.type.startsWith('image/'));
}

/**
 * One editable line of the article: a paragraph, a heading, a quote or a list
 * line. Bold, italic and links look the way readers see them. It handles the
 * keys inside the line; anything that touches another line goes to the editor.
 */
export default function EditableText({
  text,
  blockId,
  item,
  label,
  placeholder,
  className,
  disabled,
  caret,
  handlers,
}: {
  text: string;
  blockId: string;
  item?: number;
  label: string;
  placeholder: string;
  className?: string;
  disabled?: boolean;
  caret: CaretRequest | null;
  handlers: EditableTextHandlers;
}) {
  const ref = useRef<HTMLDivElement>(null);
  /** The Markdown the DOM shows now; writing it again would throw the caret away. */
  const shown = useRef<string | null>(null);

  // After every render: a typed "/" opens the menu and leaves the text as it
  // was, so the text did not change while what the line shows did. A render can
  // come late, with letters typed since; writing its text would take those
  // letters back and throw the caret to the front. So the newest text decides.
  // Before the next key press, not after: it has to meet the finished line.
  useLayoutEffect(() => {
    const el = ref.current;
    const now = handlers.newest() ?? text;
    if (el && shown.current !== now) {
      el.innerHTML = inlineMarkdownToHtml(now);
      shown.current = now;
    }
  });

  // After the text above: the caret is placed in what the line says now.
  useLayoutEffect(() => {
    if (caret && ref.current) {
      placeCaret(ref.current, caret.at, caret.column);
    }
  }, [caret]);

  function report(el: HTMLElement) {
    const markdown = blockMarkdown(el);
    const at = caretOffset(el);
    if (!markdown && el.firstChild) {
      // Browsers leave a line break in an emptied line, which hides the hint.
      el.textContent = '';
    }
    shown.current = markdown;
    handlers.onText(markdown, at);
  }

  function format(command: 'bold' | 'italic') {
    document.execCommand(command);
  }

  function enter(el: HTMLElement) {
    const { before, after } = splitAtCaret(el);
    handlers.onEnter(before, after);
  }

  // Keyboards on a phone often do not name the key, only what it is about to
  // do. Left to the browser, Enter would put a second line inside this one.
  useEffect(() => {
    const el = ref.current;
    const beforeInput = (event: InputEvent) => {
      if (!el || !event.cancelable) {
        return;
      }
      const { inputType } = event;
      if (
        inputType === 'insertParagraph' ||
        (inputType === 'insertLineBreak' && item !== undefined)
      ) {
        event.preventDefault();
        enter(el);
      } else if (inputType === 'deleteContentBackward' && caretAtEdge(el, 'start')) {
        event.preventDefault();
        handlers.onJoin(blockMarkdown(el));
      }
    };
    el?.addEventListener('beforeinput', beforeInput);
    return () => el?.removeEventListener('beforeinput', beforeInput);
  });

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const el = ref.current;
    // While a word is being composed (Japanese, Chinese) Enter accepts the word.
    // Safari says so only with the key code 229, after the composing has ended.
    if (!el || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) {
      return;
    }
    if (e.metaKey || e.ctrlKey) {
      const key = e.key.toLowerCase();
      if (key === 'b' || key === 'i') {
        e.preventDefault();
        format(key === 'b' ? 'bold' : 'italic');
      } else if (key === 'k') {
        e.preventDefault();
        handlers.onLink();
      }
      return;
    }
    if (e.key === 'Enter' && (!e.shiftKey || item !== undefined)) {
      e.preventDefault();
      enter(el);
      return;
    }
    if (e.key === 'Backspace' && caretAtEdge(el, 'start')) {
      e.preventDefault();
      handlers.onJoin(blockMarkdown(el));
      return;
    }
    if (e.shiftKey || e.altKey) {
      return;
    }
    if (e.key === 'ArrowUp' && caretOnEdgeLine(el, 'up')) {
      e.preventDefault();
      handlers.onLeave(-1, 'end', caretColumn(el));
    } else if (e.key === 'ArrowDown' && caretOnEdgeLine(el, 'down')) {
      e.preventDefault();
      handlers.onLeave(1, 'start', caretColumn(el));
    } else if (e.key === 'ArrowLeft' && caretAtEdge(el, 'start')) {
      e.preventDefault();
      handlers.onLeave(-1, 'end');
    } else if (e.key === 'ArrowRight' && caretAtEdge(el, 'end')) {
      e.preventDefault();
      handlers.onLeave(1, 'start');
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLDivElement>) {
    const el = ref.current;
    const pictures = picturesIn(e.clipboardData);
    const plain = e.clipboardData.getData('text/plain').replace(/\r\n/g, '\n');
    if (!el || (!plain && pictures.length === 0)) {
      return;
    }
    // Always as plain text: the look that came with it would be shown here and
    // then not saved.
    e.preventDefault();
    if (!plain) {
      handlers.onPictures(pictures);
    } else if (plain.trim().includes('\n') || /^(#{2,3} |```|>{1,2} |[-*] |\d+\. )/.test(plain)) {
      const { before, after } = splitAtCaret(el);
      handlers.onPasteLines(plain, before, after);
    } else {
      document.execCommand('insertText', false, plain.replace(/^\n+|\n+$/g, ''));
    }
  }

  return (
    <div
      ref={ref}
      contentEditable={!disabled}
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      data-block-id={blockId}
      data-item={item}
      data-placeholder={placeholder}
      onFocus={handlers.onFocus}
      onInput={e => report(e.currentTarget)}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      className={cn(
        'min-h-[1.75rem] w-full break-words bg-transparent outline-none',
        'empty:before:pointer-events-none empty:before:text-fg-tertiary empty:before:content-[attr(data-placeholder)]',
        '[&_a]:underline [&_a]:underline-offset-2 [&_code]:rounded [&_code]:bg-surface-raised [&_code]:px-1 [&_code]:font-mono [&_code]:text-sm',
        className
      )}
    />
  );
}
