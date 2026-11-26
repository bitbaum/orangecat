/**
 * Why the server voice did not speak, as a reason the log and the browser can
 * both read. Pure, so the classifier is tested without a vendor.
 */
export type ListenFailureReason =
  'terms' | 'no-key' | 'bad-key' | 'limit' | 'vendor-down' | 'unknown';

export const LISTEN_FAILURE_EXPLAIN: Record<ListenFailureReason, string> = {
  terms: "Groq needs its voice terms accepted once by the account's admin before it will speak.",
  'no-key': 'This server has no Groq key to speak with (GROQ_API_KEY).',
  'bad-key': "Groq turned down the server's key (GROQ_API_KEY): wrong, expired or deleted.",
  limit: "Groq's allowance for spoken words is used up for now.",
  'vendor-down': "Groq's voice service did not answer.",
  unknown: 'Groq refused to read the text and did not say why.',
};

export function classifyListenFailure(status: number, body: string): ListenFailureReason {
  const text = body.toLowerCase();
  if (text.includes('terms') || text.includes('model_terms_required')) {
    return 'terms';
  }
  if (status === 401 || status === 403) {
    return 'bad-key';
  }
  if (status === 429) {
    return 'limit';
  }
  if (status >= 500) {
    return 'vendor-down';
  }
  return 'unknown';
}
