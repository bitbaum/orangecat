/**
 * Document Text Extraction API
 *
 * POST /api/documents/extract - Extract text from uploaded files
 * Reads .txt and .md. A PDF is read in the browser and never comes here; a
 * Word file is refused with what to do instead.
 */

import {
  apiSuccess,
  apiValidationError,
  apiRateLimited,
  handleApiError,
} from '@/lib/api/standardResponse';
import { rateLimitWriteAsync, retryAfterSeconds } from '@/lib/rate-limit';
import { withAuth, type AuthenticatedRequest } from '@/lib/api/withAuth';
import {
  WORD_NOT_READ,
  detectDocumentType,
  fitDocument,
  generateTitle,
} from '@/services/documents/textExtractor';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_EXTENSIONS = ['.txt', '.md', '.markdown', '.text'];
const WORD_EXTENSIONS = ['.doc', '.docx'];

export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const { user } = request;

    const rl = await rateLimitWriteAsync(user.id);
    if (!rl.success) {
      return apiRateLimited(
        'Too many extraction requests. Please slow down.',
        retryAfterSeconds(rl)
      );
    }

    const formData = await request.formData();
    const file = formData.get('file') as File;
    if (!file) {
      return apiValidationError('No file provided');
    }

    const fileName = file.name;
    const extension = '.' + fileName.split('.').pop()?.toLowerCase();

    if (file.size > MAX_FILE_SIZE) {
      return apiValidationError(`File size must be less than ${MAX_FILE_SIZE / 1024 / 1024}MB`);
    }

    if (WORD_EXTENSIONS.includes(extension)) {
      return apiValidationError(WORD_NOT_READ);
    }

    if (!ALLOWED_EXTENSIONS.includes(extension)) {
      return apiValidationError(
        `Unsupported file type "${extension}". Supported types: ${ALLOWED_EXTENSIONS.join(', ')}`
      );
    }

    let text: string;
    try {
      text = (await file.text()).trim();
    } catch {
      return apiValidationError(
        'Could not read file content. Please ensure it is a valid text file.'
      );
    }

    if (!text) {
      return apiValidationError('File is empty. Please upload a file with content.');
    }
    const { content, notice } = fitDocument(text);

    return apiSuccess({
      title: generateTitle(fileName),
      content,
      fileType: extension,
      documentType: detectDocumentType(content, fileName),
      characterCount: content.length,
      notice,
    });
  } catch (error) {
    return handleApiError(error);
  }
});
