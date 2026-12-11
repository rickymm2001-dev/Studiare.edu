// Una entrada del blog (/blog/:slug). Se lee sin sesión. Su texto es Markdown y se pinta sin HTML crudo. Al abrirla pone
// en la cabecera el título, la descripción, el enlace canónico, Open Graph y los datos estructurados de tipo Article, y al
// salir los quita. Solo con la bandera blog prendida, apagada lleva a la portada y no pide nada a la nube
import { useCallback, useMemo } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { screenPath } from '@/app/screens';
import { isFeatureEnabled } from '@/config/featureFlags';
import { LoadFailed } from '@/features/store/parts';
import { useLoaded } from '@/features/store/useLoaded';
import { blogLaneText } from '@/i18n/lanes/blog';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Button } from '@/ui/components/button';
import { Skeleton } from '@/ui/components/skeleton';
import { EmptyState } from '@/ui/states/states';
import { headOf, serializeJsonLd } from './blogSeo';
import { blogDate } from './dates';
import { defaultLoadBlogPost, type LoadBlogPost } from './loaders';
import { MarkdownView } from './MarkdownView';
import { useDocumentHead } from './useDocumentHead';

const text = blogLaneText.post;

export interface BlogPostScreenProps {
  load?: LoadBlogPost;
  slug?: string;
  /** Se pasa en pruebas. Por omisión lee la bandera blog */
  enabled?: boolean;
}

export function BlogPostScreen({
  load = defaultLoadBlogPost,
  slug,
  enabled = isFeatureEnabled('blog'),
}: BlogPostScreenProps) {
  if (!enabled) return <Navigate to={screenPath('home')} replace />;
  return <BlogPostView load={load} {...(slug !== undefined ? { slug } : {})} />;
}

function BlogPostView({ load, slug }: { load: LoadBlogPost; slug?: string }) {
  const params = useParams();
  const key = slug ?? params.slug ?? '';
  const loader = useCallback(() => load(key), [load, key]);
  const { state, retry } = useLoaded(loader);
  const post = state.status === 'ready' && state.value.ok ? state.value.post : null;
  const head = useMemo(
    () => (post ? headOf(post, window.location.origin, import.meta.env.BASE_URL || '/') : null),
    [post],
  );
  useDocumentHead(head);

  if (state.status === 'loading') {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-4">
        <span className="sr-only">{text.loading}</span>
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (state.status === 'error' || !state.value.ok) {
    return <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />;
  }
  if (!post) {
    return (
      <EmptyState
        title={text.notFoundTitle}
        description={text.notFoundBody}
        action={
          <Button asChild variant="secondary">
            <Link to={shellNavText.paths.blog}>{text.backToList}</Link>
          </Button>
        }
      />
    );
  }

  return (
    <article className="flex min-w-0 flex-col gap-6">
      {/* Datos estructurados de la entrada. Es un bloque de datos, no código, el navegador no lo ejecuta. El JSON ya
          va con < > & escapados y entra como texto */}
      {head ? (
        <script type="application/ld+json" data-blog-jsonld="true">
          {serializeJsonLd(head.jsonLd)}
        </script>
      ) : null}
      <header className="flex max-w-3xl flex-col gap-2">
        <Link
          to={shellNavText.paths.blog}
          className="self-start text-sm font-semibold text-primary-ink underline underline-offset-4"
        >
          {text.backToList}
        </Link>
        <h1 tabIndex={-1} className="screen-title outline-none">
          {post.title}
        </h1>
        <p className="screen-lead">{post.summary}</p>
        <p className="m-0 text-sm text-fg-muted">
          {text.byline(post.authorName)}
          {', '}
          <time dateTime={post.publishedAt}>{text.published(blogDate(post.publishedAt))}</time>
          {post.updatedAt.slice(0, 10) !== post.publishedAt.slice(0, 10) ? (
            <>
              {'. '}
              <time dateTime={post.updatedAt}>{text.updated(blogDate(post.updatedAt))}</time>
            </>
          ) : null}
        </p>
      </header>
      <MarkdownView source={post.bodyMd} label={text.articleLabel} />
    </article>
  );
}
