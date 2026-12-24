// @vitest-environment jsdom
/**
 * The visual editor behaves like an editor. Found 2026-12-24: Enter never split
 * a paragraph, Backspace never joined two, a heading could not go back to a
 * paragraph, list lines took no bold, Cat's text landed at the top of the
 * article and a picture at its end.
 */
import { createRef, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import VisualArticleEditor from '@/components/articles/VisualArticleEditor';
import type { VisualEditorHandle } from '@/components/articles/useVisualEditor';
import { placeCaret } from '@/components/articles/caret';
import { linkAddress } from '@/components/articles/LinkBar';

let markdown = '';
let setMarkdown: (next: string) => void = () => {};
const editor = createRef<VisualEditorHandle>();

function Page({ start, upload }: { start: string; upload?: (file: File) => Promise<string> }) {
  const [text, setText] = useState(start);
  markdown = text;
  setMarkdown = setText;
  return (
    <VisualArticleEditor
      markdown={text}
      onChange={setText}
      handleRef={editor}
      uploadPicture={upload}
    />
  );
}

const lines = () => screen.getAllByRole('textbox');
const caretAt = (index: number, at: number | 'start' | 'end') =>
  act(() => {
    placeCaret(lines()[index], at);
    fireEvent.focus(lines()[index]);
    document.dispatchEvent(new Event('selectionchange'));
  });
const press = (index: number, key: string) => fireEvent.keyDown(lines()[index], { key });
/** Where the caret is: which line, and how many characters in. */
const caret = () => {
  const range = window.getSelection()!.getRangeAt(0);
  const line = lines().findIndex(el => el.contains(range.startContainer));
  const before = document.createRange();
  before.selectNodeContents(lines()[line]);
  before.setEnd(range.startContainer, range.startOffset);
  return [line, before.toString().length];
};
const type = (index: number, text: string) => {
  lines()[index].textContent = text;
  caretAt(index, 'end');
  fireEvent.input(lines()[index]);
};
const button = (name: string) => screen.getByRole('button', { name });

afterEach(cleanup);

describe('keys', () => {
  it('Enter splits the paragraph at the caret and keeps bold on both sides', () => {
    render(<Page start="One **two three** four" />);
    caretAt(0, 7);
    press(0, 'Enter');
    expect(markdown).toBe('One **two**\n\n**three** four');
    expect(caret()).toEqual([1, 0]);
  });

  it('Enter at the end starts an empty paragraph; at the start it makes room above', () => {
    render(<Page start={'## Title\n\nText'} />);
    caretAt(0, 'end');
    press(0, 'Enter');
    expect(lines().map(el => el.getAttribute('aria-label'))).toEqual([
      'Heading',
      'Paragraph',
      'Paragraph',
    ]);
    caretAt(0, 'start');
    press(0, 'Enter');
    expect(lines()[1]).toHaveTextContent('Title');
    expect(markdown).toBe('## Title\n\nText');
  });

  it('Backspace at the start joins the paragraph above, with the caret at the seam', () => {
    render(<Page start={'One **two**\n\nthree'} />);
    caretAt(1, 'start');
    press(1, 'Backspace');
    expect(markdown).toBe('One **two**three');
    expect(caret()).toEqual([0, 7]);
  });

  it('Backspace inside a word is left to the browser', () => {
    render(<Page start={'One\n\ntwo'} />);
    caretAt(1, 1);
    expect(press(1, 'Backspace')).toBe(true);
    expect(markdown).toBe('One\n\ntwo');
  });

  it('arrows cross from one block to the next, over a picture', () => {
    render(<Page start={'One\n\n![](https://x.test/a.jpg)\n\ntwo'} />);
    const [first, second] = screen.getAllByRole('textbox', { name: 'Paragraph' });
    act(() => placeCaret(first, 'end'));
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(second.contains(window.getSelection()!.anchorNode)).toBe(true);
    fireEvent.keyDown(second, { key: 'ArrowLeft' });
    expect(first.contains(window.getSelection()!.anchorNode)).toBe(true);
  });

  it('a typed mark turns the paragraph into what it says', () => {
    render(<Page start="Plan" />);
    type(0, '## Plan');
    expect(markdown).toBe('## Plan');
    expect(lines()[0]).toHaveTextContent('Plan');
    expect(lines()[0]).toHaveAttribute('aria-label', 'Heading');
  });
});

it('a typed / opens the list of blocks and is not left in the text', () => {
  render(<Page start="" />);
  type(0, '/');
  expect(lines()[0].textContent).toBe('');
  expect(markdown).toBe('');
});

describe('toolbar', () => {
  it('changes the current block, and changes it back', () => {
    render(<Page start={'One\n\ntwo'} />);
    caretAt(1, 'end');
    fireEvent.click(button('Heading'));
    expect(markdown).toBe('One\n\n## two');
    expect(button('Heading')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button('Heading'));
    expect(markdown).toBe('One\n\ntwo');
    fireEvent.click(button('Quote'));
    expect(markdown).toBe('One\n\n> two');
    fireEvent.click(button('Paragraph'));
    expect(markdown).toBe('One\n\ntwo');
  });

  it('turns a paragraph into a list and one list line into a heading', () => {
    render(<Page start={'One'} />);
    caretAt(0, 'end');
    fireEvent.click(button('Bullet list'));
    expect(markdown).toBe('- One');
    fireEvent.click(button('Numbered list'));
    expect(markdown).toBe('1. One');
    fireEvent.click(button('Heading'));
    expect(markdown).toBe('## One');
  });
});

describe('lists', () => {
  it('Enter starts the next line, and on an empty line ends the list', () => {
    render(<Page start={'- **One** two\n- three'} />);
    caretAt(0, 3);
    press(0, 'Enter');
    expect(markdown).toBe('- **One**\n- two\n- three');
    caretAt(2, 'end');
    press(2, 'Enter');
    expect(caret()).toEqual([3, 0]);
    press(3, 'Enter');
    expect(lines()[3]).toHaveAttribute('aria-label', 'Paragraph');
    type(3, 'After');
    expect(markdown).toBe('- **One**\n- two\n- three\n\nAfter');
  });

  it('Backspace joins the line above, and lifts the first line out', () => {
    render(<Page start={'- One\n- two'} />);
    caretAt(1, 'start');
    press(1, 'Backspace');
    expect(markdown).toBe('- Onetwo');
    caretAt(0, 'start');
    press(0, 'Backspace');
    expect(markdown).toBe('Onetwo');
  });
});

describe('where things land', () => {
  const text = 'One\n\nTwo\n\nThree';

  it('puts a picture under the paragraph the writer was in, and the next one under it', () => {
    render(<Page start={text} />);
    caretAt(0, 1);
    act(() => editor.current!.insertMarkdown('![a](https://x.test/a.jpg)'));
    act(() => editor.current!.insertMarkdown('![b](https://x.test/b.jpg)'));
    expect(markdown).toBe(
      'One\n\n![a](https://x.test/a.jpg)\n\n![b](https://x.test/b.jpg)\n\nTwo\n\nThree'
    );
  });

  it('gives the end of the current paragraph, and the end of the article before a first click', () => {
    render(<Page start={text} />);
    expect(editor.current!.getSelection()).toEqual({ start: 15, end: 15, text: '' });
    caretAt(1, 1);
    expect(editor.current!.getSelection()).toEqual({ start: 8, end: 8, text: '' });
  });

  it('gives the selected words, inside a list too', () => {
    render(<Page start={'Intro\n\n1. First thing\n2. Second thing'} />);
    act(() => {
      const node = lines()[2].firstChild!;
      window.getSelection()!.setBaseAndExtent(node, 0, node, 6);
      document.dispatchEvent(new Event('selectionchange'));
    });
    const { start, end, text: selected } = editor.current!.getSelection();
    expect(selected).toBe('Second');
    expect(markdown.slice(start, end)).toBe('Second');
  });

  it('finds the paragraph in text the editor would have spaced differently', () => {
    render(<Page start={'# Old title\nsame paragraph\n\n\n\nTwo\n\nThree'} />);
    caretAt(1, 1);
    const { end } = editor.current!.getSelection();
    expect(markdown.slice(0, end).endsWith('Two')).toBe(true);
  });

  it('stays at the same paragraph when the text changes from outside', () => {
    render(<Page start={text} />);
    caretAt(1, 1);
    act(() => setMarkdown('One\n\nTwo\n\nFrom Cat\n\nThree'));
    act(() => editor.current!.insertMarkdown('Here'));
    expect(markdown).toBe('One\n\nTwo\n\nHere\n\nFrom Cat\n\nThree');
  });

  it('puts pasted lines at the caret and keeps what was around it', () => {
    render(<Page start="Before after" />);
    caretAt(0, 7);
    fireEvent.paste(lines()[0], {
      clipboardData: { getData: () => 'A\n\n- b', files: [] },
    });
    expect(markdown).toBe('Before\n\nA\n\n- b\n\nafter');
  });

  it('stores a pasted picture and says so when it could not', async () => {
    const upload = vi.fn().mockResolvedValueOnce('https://x.test/p.png');
    upload.mockRejectedValueOnce(new Error('It is too large.'));
    render(<Page start={'One\n\nTwo'} upload={upload} />);
    const picture = new File(['x'], 'p.png', { type: 'image/png' });
    const paste = () =>
      act(async () => {
        fireEvent.paste(lines()[0], { clipboardData: { getData: () => '', files: [picture] } });
      });
    await paste();
    expect(markdown).toBe('One\n\n![](https://x.test/p.png)\n\nTwo');
    await paste();
    expect(screen.getByRole('alert')).toHaveTextContent('It is too large.');
  });
});

it('reads an address the way people write it and refuses what is not one', () => {
  expect(linkAddress(' https://example.org/a ')).toBe('https://example.org/a');
  expect(linkAddress('example.org/a')).toBe('https://example.org/a');
  expect(linkAddress('/articles')).toBe('/articles');
  expect(linkAddress('javascript:alert(1)')).toBeNull();
  expect(linkAddress('two words')).toBeNull();
});

describe('on a phone, and with old text', () => {
  const beforeInput = (index: number, inputType: string) =>
    act(() => {
      lines()[index].dispatchEvent(
        new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true })
      );
    });

  it('splits and joins when the keyboard does not name the key', () => {
    render(<Page start={'One two\n\n- a'} />);
    caretAt(0, 4);
    fireEvent.keyDown(lines()[0], { key: 'Enter', keyCode: 229 });
    expect(markdown).toBe('One two\n\n- a');
    beforeInput(0, 'insertParagraph');
    expect(markdown).toBe('One\n\ntwo\n\n- a');
    caretAt(1, 'start');
    beforeInput(1, 'deleteContentBackward');
    expect(markdown).toBe('One two\n\n- a');
  });

  it('keeps the words apart when the browser made a line by itself', () => {
    render(<Page start={'- One'} />);
    lines()[0].innerHTML = 'One<div>two</div>';
    fireEvent.input(lines()[0]);
    expect(markdown).toBe('- One\ntwo');
  });

  it.each([
    '2 * 3 * 4',
    'a ** b ** c',
    '`a * b * c` and **bold**',
    '[mail](mailto:a@example.org) and [part](#part)',
  ])('typing next to %s leaves it as it was', text => {
    render(<Page start={text} />);
    lines()[0].append(' more');
    fireEvent.input(lines()[0]);
    expect(markdown).toBe(`${text} more`);
  });

  it('keeps the name under a pull quote when it becomes something else', () => {
    render(<Page start={'One\n\n>> Words\n>> — Ann'} />);
    caretAt(1, 'end');
    fireEvent.click(button('Paragraph'));
    expect(markdown).toBe('One\n\nWords\n— Ann');
  });

  it('does not write over newer text when a picture arrives after the editor is gone', async () => {
    let arrive: (src: string) => void = () => {};
    const upload = () => new Promise<string>(resolve => (arrive = resolve));
    const onChange = vi.fn();
    const { unmount } = render(
      <VisualArticleEditor markdown="One" onChange={onChange} uploadPicture={upload} />
    );
    const files = [new File(['x'], 'p.png', { type: 'image/png' })];
    fireEvent.paste(lines()[0], { clipboardData: { getData: () => '', files } });
    unmount();
    await act(async () => arrive('https://x.test/p.png'));
    expect(onChange).not.toHaveBeenCalled();
  });
});
