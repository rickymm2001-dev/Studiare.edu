// Editor del blog (panel de cursos, pestaña Blog). La lista de entradas con su estado y el formulario para escribir una
// nueva o editar una, con el texto en Markdown y la vista previa al lado. Guarda como borrador, publica y regresa a
// borrador. Todo lo decide la base (solo admin y dueño), aquí solo se llama y se explican sus errores. Si el servidor
// todavía no tiene las funciones, lo dice con calma y no rompe la pantalla
import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { ActionNote, Panel } from '@/features/admin/CourseAdminShared';
import { showDate } from '@/features/admin/courseAdminDates';
import { BLOG_LIMITS, type AdminBlogPost, type BlogPostInput } from '@/data/blog/blogApi';
import { isValidBlogSlug, suggestBlogSlug } from '@/engines/blogSlug';
import { useLoaded } from '@/features/store/useLoaded';
import { blogLaneText } from '@/i18n/lanes/blog';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { statusTone } from '@/features/admin/tableStyles';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { blogFailureText } from './blogErrors';
import { defaultBlogAdminApi, type BlogAdminApi } from './loaders';
import { MarkdownView } from './MarkdownView';

const copy = blogLaneText.admin;

interface Editing {
  /** Cambia cada vez que se abre el editor, para empezar de cero */
  key: number;
  post: AdminBlogPost | null;
}

export function BlogAdminScreen({
  api = defaultBlogAdminApi,
  enabled = isFeatureEnabled('blog'),
}: {
  api?: BlogAdminApi;
  /** Se pasa en pruebas. Por omisión lee la bandera blog */
  enabled?: boolean;
}) {
  if (!enabled) return null;
  return <BlogAdmin api={api} />;
}

function BlogAdmin({ api }: { api: BlogAdminApi }) {
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const load = useCallback(() => {
    // reloadKey cambia la identidad de la lectura para que se repita
    return Promise.resolve(reloadKey).then(() => api.list());
  }, [api, reloadKey]);
  const { state, retry } = useLoaded(load);
  const reload = () => {
    setReloadKey((value) => value + 1);
  };

  const result = state.status === 'ready' ? state.value : null;
  const posts = result?.ok ? result.value : [];

  return (
    <div className="flex flex-col gap-4">
      <Panel title={copy.title} description={copy.description}>
        <ActionNote note={note} />
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setNote(null);
              setEditing((current) => ({ key: (current?.key ?? 0) + 1, post: null }));
            }}
          >
            {copy.newPost}
          </Button>
        </div>
        {state.status === 'loading' ? <LoadingState label={copy.loading} /> : null}
        {state.status === 'error' || (result && !result.ok) ? (
          <div className="flex flex-col items-start gap-2">
            <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
              {result && !result.ok ? blogFailureText(result) : copy.failed.unknown}
            </p>
            <Button variant="secondary" size="sm" onClick={retry}>
              {copy.retry}
            </Button>
          </div>
        ) : null}
        {result?.ok && posts.length === 0 ? (
          <p className="text-sm text-fg-muted">{copy.empty}</p>
        ) : null}
        {result?.ok && posts.length > 0 ? (
          <ResultTable
            caption={copy.listLabel}
            rows={posts}
            rowKey={(post) => post.id}
            columns={[
              {
                id: 'title',
                header: copy.columns.title,
                title: true,
                cell: (post) => (
                  <>
                    <span className="block break-words">{post.title}</span>
                    <span className="block text-fg-muted break-all">
                      {shellNavText.paths.blog}/{post.slug}
                    </span>
                  </>
                ),
              },
              {
                id: 'status',
                header: copy.columns.status,
                cell: (post) => (
                  <span className={post.status === 'published' ? statusTone.ok : statusTone.off}>
                    {copy.status[post.status]}
                  </span>
                ),
              },
              {
                id: 'date',
                header: copy.columns.date,
                cell: (post) =>
                  post.publishedAt
                    ? copy.publishedOn(showDate(post.publishedAt))
                    : copy.changedOn(showDate(post.updatedAt)),
              },
              {
                id: 'actions',
                header: '',
                actions: true,
                cell: (post) => (
                  <span className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label={copy.edit(post.title)}
                      onClick={() => {
                        setNote(null);
                        setEditing((current) => ({ key: (current?.key ?? 0) + 1, post }));
                      }}
                    >
                      {copy.form.titleEdit}
                    </Button>
                    {post.status === 'published' ? (
                      <Link
                        to={`${shellNavText.paths.blog}/${encodeURIComponent(post.slug)}`}
                        className="text-sm font-semibold text-primary-ink underline underline-offset-4"
                      >
                        {copy.view}
                      </Link>
                    ) : null}
                  </span>
                ),
              },
            ]}
          />
        ) : null}
      </Panel>
      {editing ? (
        <PostEditor
          key={editing.key}
          api={api}
          initial={editing.post}
          onNote={setNote}
          onChanged={reload}
          onClose={() => {
            setEditing(null);
          }}
        />
      ) : null}
    </div>
  );
}

interface EditorProps {
  api: BlogAdminApi;
  initial: AdminBlogPost | null;
  onNote: (note: { kind: 'ok' | 'error'; text: string } | null) => void;
  onChanged: () => void;
  onClose: () => void;
}

function PostEditor({ api, initial, onNote, onChanged, onClose }: EditorProps) {
  const [id, setId] = useState<string | null>(initial?.id ?? null);
  const [status, setStatus] = useState<'draft' | 'published'>(initial?.status ?? 'draft');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [slug, setSlug] = useState(initial?.slug ?? '');
  // Una entrada que ya existe conserva su dirección. En una nueva se sugiere hasta que alguien la toque
  const [slugTouched, setSlugTouched] = useState(initial !== null);
  const [summary, setSummary] = useState(initial?.summary ?? '');
  const [author, setAuthor] = useState(initial?.authorName ?? copy.form.authorDefault);
  const [body, setBody] = useState(initial?.bodyMd ?? '');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const input: BlogPostInput = {
    slug: slug.trim(),
    title: title.trim(),
    summary: summary.trim(),
    bodyMd: body,
    authorName: author.trim(),
  };
  const errors = {
    title:
      input.title.length < BLOG_LIMITS.titleMin || input.title.length > BLOG_LIMITS.title
        ? copy.localErrors.title
        : null,
    slug: isValidBlogSlug(input.slug) ? null : copy.localErrors.slug,
    author:
      input.authorName.length < BLOG_LIMITS.authorMin ||
      input.authorName.length > BLOG_LIMITS.author ||
      input.authorName.includes('@')
        ? copy.localErrors.author
        : null,
  };
  const valid = !errors.title && !errors.slug && !errors.author;
  // Publicada, su dirección ya anda en enlaces compartidos y en los buscadores, y cambiarla los rompe. Se queda fija
  // mientras siga publicada. Quien de verdad la necesite cambiar la regresa primero a borrador
  const slugLocked = status === 'published';

  // Guarda con la base y devuelve el id, o null si falló (ya dijo por qué)
  const persist = async (): Promise<string | null> => {
    setSubmitted(true);
    setServerError(null);
    if (!valid) return null;
    const saved = await api.save(id, input);
    if (!saved.ok) {
      const message = blogFailureText(saved);
      setServerError(message);
      onNote({ kind: 'error', text: message });
      return null;
    }
    setId(saved.value);
    return saved.value;
  };

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    onNote(null);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      const savedId = await persist();
      if (!savedId) return;
      onNote({
        kind: 'ok',
        text:
          status === 'published' ? copy.form.saved(input.title) : copy.form.savedDraft(input.title),
      });
      onChanged();
    });

  const changeStatus = (next: 'draft' | 'published') =>
    run(async () => {
      // Publicar guarda primero, para que lo que se publica sea lo que se ve en el editor
      const savedId = await persist();
      if (!savedId) return;
      const changed = await api.setStatus(savedId, next);
      if (!changed.ok) {
        const message = blogFailureText(changed);
        setServerError(message);
        onNote({ kind: 'error', text: message });
        onChanged();
        return;
      }
      setStatus(next);
      onNote({
        kind: 'ok',
        text:
          next === 'published'
            ? copy.form.published(input.title)
            : copy.form.unpublished(input.title),
      });
      onChanged();
    });

  return (
    <Panel title={id === null ? copy.form.titleNew : copy.form.titleEdit}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        noValidate
      >
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            label={copy.form.title}
            hint={copy.form.titleHint}
            value={title}
            maxLength={BLOG_LIMITS.title}
            error={submitted ? errors.title : null}
            onChange={(event) => {
              const value = event.target.value;
              setTitle(value);
              if (!slugTouched && !slugLocked) setSlug(suggestBlogSlug(value));
            }}
          />
          <TextField
            label={copy.form.slug}
            hint={
              slugLocked
                ? panelsLaneText.courseAdmin.blogSlugLocked(
                    `${shellNavText.paths.blog}/${slug.trim()}`,
                  )
                : slug.trim()
                  ? copy.form.slugPreview(slug.trim())
                  : copy.form.slugHint
            }
            value={slug}
            readOnly={slugLocked}
            maxLength={BLOG_LIMITS.slug}
            autoCapitalize="none"
            spellCheck={false}
            error={submitted ? errors.slug : null}
            onChange={(event) => {
              if (slugLocked) return;
              setSlugTouched(true);
              setSlug(event.target.value);
            }}
          />
        </div>
        <TextAreaField
          label={copy.form.summary}
          hint={copy.form.summaryHint}
          value={summary}
          rows={2}
          maxLength={BLOG_LIMITS.summary}
          onChange={(event) => {
            setSummary(event.target.value);
          }}
        />
        <TextField
          label={copy.form.author}
          hint={copy.form.authorHint}
          value={author}
          maxLength={BLOG_LIMITS.author}
          error={submitted ? errors.author : null}
          onChange={(event) => {
            setAuthor(event.target.value);
          }}
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-1">
            <TextAreaField
              label={copy.form.body}
              hint={copy.form.bodyHint}
              value={body}
              rows={18}
              maxLength={BLOG_LIMITS.body}
              spellCheck
              onChange={(event) => {
                setBody(event.target.value);
              }}
            />
            <p className="m-0 text-xs text-fg-muted">
              {copy.form.counter(body.length, BLOG_LIMITS.body)}
            </p>
          </div>
          <section
            aria-labelledby="blog-vista-previa"
            className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-cream p-4"
          >
            <h3 id="blog-vista-previa" className="m-0 text-base font-extrabold text-heading">
              {copy.form.previewTitle}
            </h3>
            {body.trim() ? (
              <MarkdownView source={body} />
            ) : (
              <p className="m-0 text-sm text-fg-muted">{copy.form.previewEmpty}</p>
            )}
          </section>
        </div>
        {serverError ? (
          <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
            {serverError}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={status === 'published' ? 'success' : 'neutral'}>
            {copy.status[status]}
          </Badge>
          <Button type="submit" disabled={busy}>
            {busy ? copy.form.saving : copy.form.save}
          </Button>
          {status === 'draft' ? (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void changeStatus('published')}
            >
              {copy.form.publish}
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void changeStatus('draft')}
            >
              {copy.form.unpublish}
            </Button>
          )}
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            {copy.form.cancel}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
