import type { ChangeArticle } from '@/components/articles/useArticleChange';
import ArticleInvite from './ArticleInvite';
import ArticleVersions from './ArticleVersions';

/** What only the author sees under their article: a draft's invite link, and its earlier versions. */
export default function ArticleOwnerTools({ article }: { article: ChangeArticle }) {
  return (
    <>
      {article.visibility === 'private' && (
        <ArticleInvite articleId={article.id} slug={article.slug} />
      )}
      <ArticleVersions article={article} />
    </>
  );
}
