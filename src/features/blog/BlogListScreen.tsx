// Lista pública del blog (/blog). Se lee sin sesión, con el marco del visitante o el del alumno según haya sesión. Cada
// entrada muestra título, resumen, fecha y autor, con enlace a /blog/:slug. Se pagina de diez en diez con un botón. Solo
// con la bandera blog prendida, apagada lleva a la portada y no pide nada a la nube
import { useCallback, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import { BLOG_PAGE_SIZE, type BlogPostCard } from '@/data/blog/blogApi';
import { LoadFailed } from '@/features/store/parts';
import { useLoaded } from '@/features/store/useLoaded';
import { blogLaneText } from '@/i18n/lanes/blog';
import { Button } from '@/ui/components/button';
import { Card } from '@/ui/components/card';
import { Skeleton } from '@/ui/components/skeleton';
import { EmptyState } from '@/ui/states/states';
import { blogPostPath, blogUrl } from './blogSeo';
import { blogDate } from './dates';
import { defaultLoadBlogPosts, type LoadBlogPosts } from './loaders';
import { useDocumentHead } from './useDocumentHead';

const text = blogLaneText.list;

export interface BlogListScreenProps {
  load?: LoadBlogPosts;
  /** Se pasa en pruebas. Por omisión lee la bandera blog */
  enabled?: boolean;
}

export function BlogListScreen({
  load = defaultLoadBlogPosts,
  enabled = isFeatureEnabled('blog'),
}: BlogListScreenProps) {
  if (!enabled) return <Navigate to={screenPath('home')} replace />;
  return <BlogList load={load} />;
}

function BlogList({ load }: { load: LoadBlogPosts }) {
  const first = useCallback(() => load(null), [load]);
  const { state, retry } = useLoaded(first);
  const [more, setMore] = useState<BlogPostCard[]>([]);
  const [exhausted, setExhausted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);

  useDocumentHead({
    description: text.metaDescription,
    canonical: blogUrl(window.location.origin),
    ogType: 'website',
  });

  if (state.status === 'loading') {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-4">
        <span className="sr-only">{text.loading}</span>
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }
  if (state.status === 'error' || !state.value.ok) {
    const unavailable =
      state.status === 'ready' && !state.value.ok && state.value.reason === 'unavailable';
    return (
      <>
        <ScreenHeader title={text.title} documentTitle={text.documentTitle} />
        <LoadFailed
          title={unavailable ? text.unavailableTitle : text.errorTitle}
          body={unavailable ? text.unavailableBody : text.errorBody}
          onRetry={retry}
        />
      </>
    );
  }

  const firstPage = state.value.posts;
  const posts = [...firstPage, ...more];
  const last = posts[posts.length - 1];
  const hasMore = !exhausted && firstPage.length >= BLOG_PAGE_SIZE && last !== undefined;

  const loadMore = async () => {
    if (busy || !last) return;
    setBusy(true);
    setMoreFailed(false);
    const result = await load(last.publishedAt);
    setBusy(false);
    if (!result.ok) {
      setMoreFailed(true);
      return;
    }
    setMore((current) => [...current, ...result.posts]);
    if (result.posts.length < BLOG_PAGE_SIZE) setExhausted(true);
  };

  return (
    <>
      <ScreenHeader
        title={text.title}
        documentTitle={text.documentTitle}
        description={text.description}
      />
      {posts.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title={text.emptyTitle}
            description={text.emptyBody}
            action={
              <Button asChild variant="secondary">
                <Link to={screenPath('home')}>{text.backToHome}</Link>
              </Button>
            }
          />
        </div>
      ) : (
        <ul aria-label={text.regionLabel} className="m-0 mt-8 flex list-none flex-col gap-4 p-0">
          {posts.map((post) => (
            <li key={post.slug}>
              <Card lift={false} className="flex flex-col gap-2">
                <h2 className="m-0 text-xl font-extrabold text-heading">
                  <Link
                    to={blogPostPath(post.slug)}
                    aria-label={text.read(post.title)}
                    className="rounded-sm text-primary-ink underline-offset-4 hover:underline"
                  >
                    {post.title}
                  </Link>
                </h2>
                <p className="m-0 max-w-prose text-base text-fg">{post.summary}</p>
                <p className="m-0 text-sm text-fg-muted">
                  {text.byline(post.authorName, blogDate(post.publishedAt))}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {posts.length > 0 ? (
        <div className="mt-6 flex flex-col items-start gap-2">
          {moreFailed ? (
            <p role="alert" className="text-sm text-danger">
              {text.moreFailed}
            </p>
          ) : null}
          {hasMore ? (
            <Button variant="secondary" onClick={() => void loadMore()} disabled={busy}>
              {busy ? text.moreLoading : text.more}
            </Button>
          ) : (
            <p className="m-0 text-sm text-fg-muted">{text.end}</p>
          )}
        </div>
      ) : null}
    </>
  );
}
