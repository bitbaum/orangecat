import { Globe, Lock, Users } from 'lucide-react';
import { ARTICLE_COPY } from '@/config/articles';
import type { Article } from '@/services/articles/types';
import ArticleOwnerActions from './ArticleOwnerActions';
import ArticlePublishDraft from './ArticlePublishDraft';

const AUDIENCE = {
  public: { Icon: Globe, words: ARTICLE_COPY.reader.publicNotice },
  followers: { Icon: Users, words: ARTICLE_COPY.reader.followersNotice },
  private: { Icon: Lock, words: ARTICLE_COPY.reader.privateNotice },
} as const;

/**
 * What the author does with their own article, above its title: who can read
 * it, Publish while it is a draft, Edit, Delete. It was only at the foot, so on
 * a long article the way to change it was a long scroll away.
 */
export default function ArticleOwnerRow({ article }: { article: Article }) {
  const { Icon, words } = AUDIENCE[article.visibility];
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-md border border-subtle bg-surface-raised/30 px-3 py-2">
      <span className="inline-flex items-center gap-1.5 text-sm text-fg-secondary">
        <Icon className="h-4 w-4" aria-hidden="true" />
        {words}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {article.visibility === 'private' && (
          <ArticlePublishDraft
            articleId={article.id}
            slug={article.slug}
            authorId={article.authorProfileId}
          />
        )}
        <ArticleOwnerActions articleId={article.id} slug={article.slug} />
      </div>
    </div>
  );
}
