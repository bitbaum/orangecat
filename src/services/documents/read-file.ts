/** A file someone picked, as the text of a document. Runs in the browser. */
import { API_ROUTES } from '@/config/api-routes';
import { PDF_ASSETS_URL } from '@/config/pdf-assets';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import { fitDocument, generateTitle } from './textExtractor';

export interface FileText {
  title: string;
  content: string;
  fileType: string;
  /** Said when not all of the file is in `content`. */
  notice: string | null;
}

/** The text of a PDF. One that is only pictures of pages has none to give. */
export async function readPdfFile(file: File): Promise<FileText> {
  // Loaded when the first PDF is picked: the reader is large and most files are not one.
  const { readPdf } = await import('@bitbaum/chatkit/pdf');
  const reading = await readPdf(file, { maxSheets: 0, assetsUrl: PDF_ASSETS_URL }).catch(() => {
    throw new Error('This PDF could not be opened. If it has a password, remove it and try again.');
  });
  if (reading.kind !== 'text' || !reading.text.trim()) {
    throw new Error(
      'This PDF holds pictures of its pages and no text, so there is nothing to take from it. Type or paste the text instead.'
    );
  }
  return { title: generateTitle(file.name), fileType: '.pdf', ...fitDocument(reading.text.trim()) };
}

/** The text of a .txt or .md file, read by the server. */
export async function readTextFile(file: File): Promise<FileText> {
  const form = new FormData();
  form.append('file', file);
  const response = await fetch(API_ROUTES.DOCUMENTS.EXTRACT, { method: 'POST', body: form });
  const answer = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: FileText;
  } | null;
  if (!response.ok || !answer?.success || !answer.data) {
    throw new Error(apiErrorMessage(answer, 'The file could not be read. Try again.'));
  }
  const { title, content, fileType, notice } = answer.data;
  return { title, content, fileType, notice: notice ?? null };
}
