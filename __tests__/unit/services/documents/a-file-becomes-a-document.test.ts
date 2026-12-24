/** A picked file becomes a document's text, and whatever is missing from it is said. */
import { documentSchema } from '@/lib/validation/documents';
import { DOCUMENT_CONTENT_LIMIT } from '@/config/documents';
import { readPdfFile, readTextFile } from '@/services/documents/read-file';
import { fitDocument } from '@/services/documents/textExtractor';

const readPdf = vi.hoisted(() => vi.fn());
vi.mock('@bitbaum/chatkit/pdf', () => ({ readPdf }));

const pdf = new File(['x'], 'my_plan.pdf', { type: 'application/pdf' });

afterEach(() => vi.unstubAllGlobals());

it('says how much of a long file is there, and what is there can be saved', () => {
  const { content, notice } = fitDocument('a'.repeat(DOCUMENT_CONTENT_LIMIT + 1234));
  expect(notice).toMatch(/Only the first 50\D?000 of its 51\D?234 characters/);
  expect(documentSchema.safeParse({ title: 'T', content }).success).toBe(true);
  expect(fitDocument('short')).toEqual({ content: 'short', notice: null });
});

it('takes the text of a PDF', async () => {
  readPdf.mockResolvedValue({ kind: 'text', text: 'The plan.', pageCount: 1 });
  expect(await readPdfFile(pdf)).toEqual({
    title: 'My Plan',
    content: 'The plan.',
    fileType: '.pdf',
    notice: null,
  });
});

it('says why a scanned or locked PDF gives nothing', async () => {
  readPdf.mockResolvedValue({ kind: 'pages', sheets: [], pageCount: 3, pagesShown: 0 });
  await expect(readPdfFile(pdf)).rejects.toThrow(/no text/);
  readPdf.mockRejectedValue(new Error('PasswordException'));
  await expect(readPdfFile(pdf)).rejects.toThrow(/password/);
});

it('hands on what the server said about a text file', async () => {
  const data = { title: 'Notes', content: 'x', fileType: '.txt', notice: 'Only the first part.' };
  vi.stubGlobal('fetch', async () => Response.json({ success: true, data }));
  expect(await readTextFile(new File(['x'], 'notes.txt'))).toEqual(data);
  vi.stubGlobal('fetch', async () => new Response('gateway', { status: 502 }));
  await expect(readTextFile(new File(['x'], 'notes.txt'))).rejects.toThrow(/could not be read/);
});
