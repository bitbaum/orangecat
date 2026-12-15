import { SITE_URL } from '@/config/brand';
import { getOwnInviteKey } from '@/services/articles/invite-server';
import ArticleInviteControl from './ArticleInviteControl';

/** The author's invite link for their own draft; the key is read on the server, for them only. */
export default async function ArticleInvite({
  articleId,
  slug,
}: {
  articleId: string;
  slug: string;
}) {
  const key = await getOwnInviteKey(articleId);
  return (
    <ArticleInviteControl
      articleId={articleId}
      slug={slug}
      initialKey={key}
      inviteUrlBase={SITE_URL}
    />
  );
}
