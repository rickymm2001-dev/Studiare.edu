// Editor del blog (apartado Blog de Administración). La lista de entradas con su estado y su filtro, y en su lugar el
// formulario para escribir una nueva o editar una, con el texto en Markdown y la vista previa al lado. Publicar y cerrar
// con cambios sin guardar piden confirmar. Guarda como borrador, publica y regresa a
// borrador. Todo lo decide la base (solo admin y dueño), aquí solo se llama y se explican sus errores. Si el servidor
// todavía no tiene las funciones, lo dice con calma y no rompe la pantalla
import { Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { isFeatureEnabled } from '@/config/featureFlags';
import { ActionNote, ConfirmPanel } from '@/features/admin/CourseAdminShared';
import { showDate } from '@/features/admin/courseAdminDates';
import { BLOG_LIMITS, type AdminBlogPost, type BlogPostInput } from '@/data/blog/blogApi';
import { isValidBlogSlug, suggestBlogSlug } from '@/engines/blogSlug';
import { useLoaded } from '@/features/store/useLoaded';
import { blogLaneText } from '@/i18n/lanes/blog';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { TextAreaField, TextField } from '@/ui/components/field';
import { FilterChip } from '@/ui/components/filter-chip';
import { ResultTable } from '@/ui/components/result-table';
import { LoadingState } from '@/ui/states/states';
import { blogFailureText } from './blogErrors';
import { defaultBlogAdminApi, type BlogAdminApi } from './loaders';
import { MarkdownView } from './MarkdownView';

const copy = blogLaneText.admin;

type Filter = 'all' | 'published' | 'draft';
const FILTERS: readonly Filter[] = ['all', 'published', 'draft'];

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
  const [filter, setFilter] = useState<Filter>('all');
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
  const shown = filter === 'all' ? posts : posts.filter((post) => post.status === filter);

  // Al cerrar el editor el foco regresa al botón de nueva entrada, porque la lista se vuelve a montar
  const returnFocus = useRef(false);
  const newButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (editing === null && returnFocus.current) {
      returnFocus.current = false;
      newButton.current?.focus();
    }
  }, [editing]);

  const open = (post: AdminBlogPost | null) => {
    setNote(null);
    setEditing((current) => ({ key: (current?.key ?? 0) + 1, post }));
  };

  if (editing) {
    return (
      <div className="flex flex-col gap-3">
        <ActionNote note={note} />
        <PostEditor
          key={editing.key}
          api={api}
          initial={editing.post}
          onNote={setNote}
          onChanged={reload}
          onClose={() => {
            returnFocus.current = true;
            setEditing(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label={copy.filters.label} className="flex flex-wrap gap-2">
          {FILTERS.map((value) => (
            <FilterChip
              key={value}
              pressed={filter === value}
              onPressedChange={() => {
                setFilter(value);
              }}
            >
              {copy.filters[value]}
            </FilterChip>
          ))}
        </div>
        <Button
          ref={newButton}
          type="button"
          size="sm"
          className="ml-auto"
          onClick={() => {
            open(null);
          }}
        >
          <Plus aria-hidden />
          {copy.newPost}
        </Button>
      </div>
      <p className="m-0 text-sm text-fg-muted">{copy.description}</p>
      <ActionNote note={note} />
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
      {filter !== 'all' && posts.length > 0 && shown.length === 0 ? (
        <p className="text-sm text-fg-muted">{copy.emptyFilter[filter]}</p>
      ) : null}
      {shown.length > 0 ? (
        <ResultTable
          caption={copy.listLabel}
          rows={shown}
          rowKey={(post) => post.id}
          columns={[
            {
              id: 'title',
              header: copy.columns.title,
              title: true,
              cell: (post) => (
                <>
                  <span className="block break-words">{post.title}</span>
                  <span className="block font-normal break-all text-fg-muted">
                    {shellNavText.paths.blog}/{post.slug}
                  </span>
                </>
              ),
            },
            {
              id: 'status',
              header: copy.columns.status,
              cell: (post) => (
                <Badge variant={post.status === 'published' ? 'success' : 'neutral'}>
                  {copy.status[post.status]}
                </Badge>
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
              align: 'right',
              cell: (post) => (
                <span className="flex flex-wrap items-center justify-end gap-3">
                  {post.status === 'published' ? (
                    <Link
                      to={`${shellNavText.paths.blog}/${encodeURIComponent(post.slug)}`}
                      className="inline-flex min-h-9 items-center text-sm font-semibold text-primary-ink underline-offset-4 hover:underline"
                    >
                      {copy.view}
                    </Link>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label={copy.edit(post.title)}
                    onClick={() => {
                      open(post);
                    }}
                  >
                    {copy.form.titleEdit}
                  </Button>
                </span>
              ),
            },
          ]}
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
  // Lo último guardado, o como nació el editor, para saber si al cerrar se pierde algo
  const [stored, setStored] = useState(() => JSON.stringify(input));
  const dirty = JSON.stringify(input) !== stored;
  const [asking, setAsking] = useState<'publish' | 'discard' | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);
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
    setStored(JSON.stringify(input));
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

  // Publicar se ve en el sitio, así que primero se revisa lo escrito y luego se pide el sí
  const askPublish = () => {
    setSubmitted(true);
    setServerError(null);
    onNote(null);
    if (valid) setAsking('publish');
  };

  const close = () => {
    if (dirty) setAsking('discard');
    else onClose();
  };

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

  // Las confirmaciones van fuera del formulario, porque sus botones lo enviarían
  return (
    <section aria-labelledby="blog-editor-titulo" className="@container flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="blog-editor-titulo"
          ref={heading}
          tabIndex={-1}
          className="m-0 text-lg font-bold text-heading"
        >
          {id === null ? copy.form.titleNew : copy.form.titleEdit}
        </h2>
        <Badge variant={status === 'published' ? 'success' : 'neutral'}>
          {copy.status[status]}
        </Badge>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={close}>
            {copy.form.cancel}
          </Button>
          <Button
            type="submit"
            form="blog-editor-form"
            variant={status === 'published' ? 'primary' : 'secondary'}
            size="sm"
            disabled={busy}
          >
            {busy ? copy.form.saving : copy.form.save}
          </Button>
          {status === 'draft' ? (
            <Button type="button" size="sm" disabled={busy} onClick={askPublish}>
              {copy.form.publish}
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void changeStatus('draft')}
            >
              {copy.form.unpublish}
            </Button>
          )}
        </div>
      </div>
      {asking === 'publish' ? (
        <ConfirmPanel
          tone="primary"
          title={copy.form.publishConfirm.title}
          body={copy.form.publishConfirm.body}
          confirmLabel={copy.form.publishConfirm.confirm}
          busy={busy}
          onConfirm={() => {
            setAsking(null);
            void changeStatus('published');
          }}
          onCancel={() => {
            setAsking(null);
          }}
        />
      ) : null}
      {asking === 'discard' ? (
        <ConfirmPanel
          title={copy.form.discard.title}
          body={copy.form.discard.body}
          confirmLabel={copy.form.discard.confirm}
          cancelLabel={copy.form.discard.stay}
          busy={busy}
          onConfirm={onClose}
          onCancel={() => {
            setAsking(null);
          }}
        />
      ) : null}
      {serverError ? (
        <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {serverError}
        </p>
      ) : null}
      <form
        id="blog-editor-form"
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        noValidate
      >
        <div className="grid items-start gap-3 @2xl:grid-cols-2 @4xl:grid-cols-3">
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
        <div className="grid gap-4 @3xl:grid-cols-2">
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
            className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-muted p-4"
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
      </form>
    </section>
  );
}
