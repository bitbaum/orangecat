/**
 * Client-side draft handoff into `/articles/new` from the Wall ("Expand into
 * article") and The Studio ("Continue as article"). Stored in sessionStorage
 * so long text never hits URL length limits and survives a sign-in bounce.
 */

const HANDOFF_KEY = 'oc:article-handoff:v1';

export interface ArticleHandoff {
  title?: string;
  body: string;
  coverImage?: string;
  source: 'wall' | 'studio';
}

export function saveArticleHandoff(handoff: ArticleHandoff): void {
  try {
    window.sessionStorage.setItem(HANDOFF_KEY, JSON.stringify(handoff));
  } catch {
    // Private mode or full storage: caller still navigates cleanly.
  }
}

export function consumeArticleHandoff(): ArticleHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(HANDOFF_KEY);
    if (!raw) {
      return null;
    }
    window.sessionStorage.removeItem(HANDOFF_KEY);
    const parsed = JSON.parse(raw) as Partial<ArticleHandoff>;
    if (!parsed || typeof parsed.body !== 'string') {
      return null;
    }
    return {
      title: typeof parsed.title === 'string' ? parsed.title : undefined,
      body: parsed.body,
      coverImage: typeof parsed.coverImage === 'string' ? parsed.coverImage : undefined,
      source: parsed.source === 'studio' ? 'studio' : 'wall',
    };
  } catch {
    return null;
  }
}
