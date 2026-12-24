/**
 * Document Text Extraction Helpers
 *
 * Pure functions for extracting metadata from uploaded text files.
 */

import { DOCUMENT_CONTENT_LIMIT } from '@/config/documents';
import { formatNumber } from '@/utils/locale';

/** Why a Word file is refused, and the way round it that keeps the text. */
export const WORD_NOT_READ =
  'Word files cannot be read here. In Word, choose Save as, pick PDF, and upload that file.';

/**
 * The text cut to what one document holds, and the sentence that says so.
 * It used to be cut without a word, so the end of a long file was simply gone.
 */
export function fitDocument(text: string): { content: string; notice: string | null } {
  if (text.length <= DOCUMENT_CONTENT_LIMIT) {
    return { content: text, notice: null };
  }
  return {
    content: text.slice(0, DOCUMENT_CONTENT_LIMIT),
    notice: `This file is too long for one document. Only the first ${formatNumber(DOCUMENT_CONTENT_LIMIT)} of its ${formatNumber(text.length)} characters are here. Put the rest in a second document.`,
  };
}

/** Generate a human-readable title from a filename */
export function generateTitle(fileName: string): string {
  const nameWithoutExt = fileName.replace(/\.[^/.]+$/, '');
  const cleaned = nameWithoutExt
    .replace(/[-_]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned
    .split(' ')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

/** Detect document type from filename and content keywords */
export function detectDocumentType(content: string, fileName: string): string {
  const lc = content.toLowerCase();
  const ln = fileName.toLowerCase();

  if (ln.includes('goal') || ln.includes('objective')) {
    return 'goals';
  }
  if (ln.includes('skill') || ln.includes('resume') || ln.includes('cv')) {
    return 'skills';
  }
  if (ln.includes('finance') || ln.includes('budget') || ln.includes('money')) {
    return 'finances';
  }
  if (ln.includes('business') || ln.includes('plan') || ln.includes('startup')) {
    return 'business_plan';
  }

  if (lc.includes('my goal') || lc.includes('objective') || lc.includes('i want to achieve')) {
    return 'goals';
  }
  if (lc.includes('experience') || lc.includes('skill') || lc.includes('proficient')) {
    return 'skills';
  }
  if (
    lc.includes('budget') ||
    lc.includes('income') ||
    lc.includes('expense') ||
    lc.includes('savings')
  ) {
    return 'finances';
  }
  if (lc.includes('business') || lc.includes('market') || lc.includes('revenue')) {
    return 'business_plan';
  }

  return 'notes';
}
