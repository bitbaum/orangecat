import { notFound, redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { getArticleBySlug } from '@/services/articles/get-article';
import { readPendingEdit } from '@/services/articles/pending-edit-store';
import { ROUTES } from '@/config/routes';
import { UNTITLED_ARTICLE } from '@/config/articles';
import ArticleComposer from '../../new/ArticleComposer';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function EditArticlePage({ params }: PageProps) {
  const { slug } = await params;

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`${ROUTES.AUTH}?mode=login&from=${encodeURIComponent(`/articles/${slug}/edit`)}`);
  }

  const article = await getArticleBySlug(slug);

  // Only the author may edit (mutations are RLS-protected regardless).
  if (!article || user.id !== article.authorProfileId) {
    notFound();
  }

  const live = {
    // The name a draft without a title goes by is not one its writer chose.
    title:
      article.visibility === 'private' && article.title === UNTITLED_ARTICLE ? '' : article.title,
    excerpt: article.excerpt,
    coverImage: article.coverImage ?? '',
    body: article.body,
    visibility: article.visibility,
  };
  const published = article.visibility !== 'private';
  const pending = published ? await readPendingEdit(supabase, article.id) : null;
  const waiting = pending && 'edit' in pending ? pending.edit : null;

  return (
    <ArticleComposer
      key={`${user.id}:${article.id}`}
      user={{ id: user.id }}
      initial={{
        id: article.id,
        slug: article.slug,
        published,
        live,
        current: waiting ?? live,
        respondTo: article.respondTo,
      }}
    />
  );
}
