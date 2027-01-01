// @vitest-environment jsdom
// El blog. La lista, una entrada con su cabecera para Google, el editor del admin y el menú con la bandera. Todos los
// textos de entradas son de relleno, con etiqueta de prueba. Nada pide a la nube, cada pantalla recibe lo que lee
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navForRole } from '@/app/navigation';
import type { AdminBlogPost, BlogPost, BlogPostCard } from '@/data/blog/blogApi';
import { blogLaneText } from '@/i18n/lanes/blog';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { BlogAdminScreen } from './BlogAdminScreen';
import { BlogListScreen } from './BlogListScreen';
import { BlogPostScreen } from './BlogPostScreen';
import { applyHead } from './useDocumentHead';
import type { BlogAdminApi } from './loaders';

afterEach(() => {
  cleanup();
  document.querySelectorAll('[data-blog-jsonld]').forEach((node) => {
    node.remove();
  });
});

const card = (n: number, patch: Partial<BlogPostCard> = {}): BlogPostCard => ({
  slug: `entrada-de-prueba-${String(n)}`,
  title: `Entrada de prueba ${String(n)} (texto de relleno)`,
  summary: `Resumen de relleno ${String(n)}`,
  authorName: 'Autor de prueba',
  publishedAt: `2026-12-${String(10 + n).padStart(2, '0')}T12:00:00.000000+00:00`,
  ...patch,
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

describe('lista del blog', () => {
  const renderList = (props: Parameters<typeof BlogListScreen>[0]) =>
    render(
      <MemoryRouter initialEntries={['/blog']}>
        <Routes>
          <Route path="/blog" element={<BlogListScreen {...props} />} />
          <Route path="/" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );

  it('muestra título, resumen, fecha y autor, con enlace a la entrada', async () => {
    renderList({ enabled: true, load: () => Promise.resolve({ ok: true, posts: [card(1)] }) });
    expect(
      await screen.findByRole('heading', { level: 1, name: blogLaneText.list.title }),
    ).toBeVisible();
    const list = screen.getByRole('list', { name: blogLaneText.list.regionLabel });
    expect(within(list).getByText('Resumen de relleno 1')).toBeVisible();
    expect(within(list).getByText(/Por Autor de prueba, 11 de diciembre de 2026/)).toBeVisible();
    expect(within(list).getByRole('link', { name: /Entrada de prueba 1/ })).toHaveAttribute(
      'href',
      '/blog/entrada-de-prueba-1',
    );
    expect(screen.getByText(blogLaneText.list.end)).toBeVisible();
  });

  it('con la bandera apagada lleva a la portada y no pide nada', async () => {
    const load = vi.fn();
    renderList({ enabled: false, load });
    expect(await screen.findByTestId('where')).toHaveTextContent('/');
    expect(load).not.toHaveBeenCalled();
  });

  it('sin entradas lo dice', async () => {
    renderList({ enabled: true, load: () => Promise.resolve({ ok: true, posts: [] }) });
    expect(await screen.findByText(blogLaneText.list.emptyTitle)).toBeVisible();
  });

  it('un fallo ofrece reintentar, y un servidor sin blog lo dice con calma', async () => {
    renderList({ enabled: true, load: () => Promise.resolve({ ok: false, reason: 'failed' }) });
    expect((await screen.findAllByText(blogLaneText.list.errorTitle))[0]).toBeVisible();
    cleanup();
    renderList({
      enabled: true,
      load: () => Promise.resolve({ ok: false, reason: 'unavailable' }),
    });
    expect((await screen.findAllByText(blogLaneText.list.unavailableTitle))[0]).toBeVisible();
  });

  it('pasa de página con la fecha de la última y deja de ofrecerla cuando ya no hay más', async () => {
    const first = Array.from({ length: 10 }, (_, i) => card(i + 1));
    const last = first[9];
    const load = vi.fn((before: string | null) =>
      Promise.resolve(
        before === null
          ? { ok: true as const, posts: first }
          : { ok: true as const, posts: [card(20, { title: 'Entrada anterior de prueba' })] },
      ),
    );
    renderList({ enabled: true, load });
    fireEvent.click(await screen.findByRole('button', { name: blogLaneText.list.more }));
    expect(await screen.findByText('Entrada anterior de prueba')).toBeVisible();
    expect(load).toHaveBeenLastCalledWith(last?.publishedAt);
    expect(screen.queryByRole('button', { name: blogLaneText.list.more })).toBeNull();
  });

  it('si falla la página siguiente avisa y deja el botón', async () => {
    const first = Array.from({ length: 10 }, (_, i) => card(i + 1));
    const load = vi.fn((before: string | null) =>
      Promise.resolve(
        before === null
          ? { ok: true as const, posts: first }
          : { ok: false as const, reason: 'failed' as const },
      ),
    );
    renderList({ enabled: true, load });
    fireEvent.click(await screen.findByRole('button', { name: blogLaneText.list.more }));
    expect(await screen.findByText(blogLaneText.list.moreFailed)).toBeVisible();
    expect(screen.getByRole('button', { name: blogLaneText.list.more })).toBeEnabled();
  });
});

describe('una entrada', () => {
  const post = (patch: Partial<BlogPost> = {}): BlogPost => ({
    ...card(1),
    bodyMd:
      '## Subtítulo de prueba\n\nTexto de **relleno** con [un enlace](https://ejemplo.mx/a) y [uno malo](javascript:alert(1)).\n\n- uno\n- dos',
    updatedAt: '2026-12-12T12:00:00.000000+00:00',
    ...patch,
  });
  const renderPost = (
    props: Parameters<typeof BlogPostScreen>[0],
    path = '/blog/entrada-de-prueba-1',
  ) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogPostScreen {...props} />} />
          <Route path="/" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );

  it('pinta el Markdown con elementos, sin HTML crudo y con enlaces seguros', async () => {
    const view = renderPost({
      enabled: true,
      load: () =>
        Promise.resolve({
          ok: true,
          post: post({
            bodyMd:
              '<script>window.hackeado = 1</script>\n\n<img src=x onerror="window.hackeado = 2">\n\n[malo](javascript:window.hackeado=3) y [bueno](https://ejemplo.mx/a) y **negrita**',
          }),
        }),
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: /Entrada de prueba 1/ }),
    ).toBeVisible();
    const body = screen.getByRole('region', { name: blogLaneText.post.articleLabel });
    // El HTML escrito en el texto es texto, no nodos
    expect(body.querySelector('script')).toBeNull();
    expect(body.querySelector('img')).toBeNull();
    expect(body.textContent).toContain('<script>window.hackeado = 1</script>');
    expect(view.container.querySelector('[onerror]')).toBeNull();
    expect((window as unknown as { hackeado?: number }).hackeado).toBeUndefined();
    // Solo hay un enlace, el seguro, con rel y destino
    const links = body.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://ejemplo.mx/a');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(body.querySelector('strong')).toHaveTextContent('negrita');
    expect(body.textContent).toContain('malo');
  });

  it('pone en la cabecera título, descripción, canónico, Open Graph y Article, y los quita al salir', async () => {
    const before = {
      title: document.title,
      description: document.head.querySelector('meta[name="description"]'),
    };
    const staticDescription = document.createElement('meta');
    staticDescription.setAttribute('name', 'description');
    staticDescription.setAttribute('content', 'Descripción fija de prueba');
    document.head.appendChild(staticDescription);
    document.title = 'Título fijo de prueba';
    const view = renderPost({
      enabled: true,
      load: () =>
        Promise.resolve({
          ok: true,
          // Un texto que intenta cerrar la etiqueta del JSON-LD
          post: post({
            title: 'Entrada </script><script>x</script> de prueba',
            authorName: 'Autor & de prueba',
          }),
        }),
    });
    await screen.findByRole('heading', { level: 1 });
    await waitFor(() => {
      expect(document.title).toBe(
        blogLaneText.post.documentTitle('Entrada </script><script>x</script> de prueba'),
      );
    });
    expect(staticDescription).toHaveAttribute('content', 'Resumen de relleno 1');
    const canonical = document.head.querySelector('link[rel="canonical"]');
    expect(canonical).toHaveAttribute('href', `${window.location.origin}/blog/entrada-de-prueba-1`);
    expect(document.head.querySelector('meta[property="og:type"]')).toHaveAttribute(
      'content',
      'article',
    );
    expect(document.head.querySelector('meta[property="og:url"]')).toHaveAttribute(
      'content',
      `${window.location.origin}/blog/entrada-de-prueba-1`,
    );
    const ld = document.querySelector('script[type="application/ld+json"]');
    expect(ld).not.toBeNull();
    // El JSON no puede cerrar la etiqueta, y al leerlo trae el texto tal cual
    expect(ld?.textContent).not.toContain('</script>');
    expect(ld?.textContent).not.toContain('<');
    const data = JSON.parse(ld?.textContent ?? '{}') as Record<string, unknown>;
    expect(data).toMatchObject({
      '@type': 'Article',
      headline: 'Entrada </script><script>x</script> de prueba',
      inLanguage: 'es-MX',
      datePublished: card(1).publishedAt,
      dateModified: '2026-12-12T12:00:00.000000+00:00',
      author: { '@type': 'Person', name: 'Autor & de prueba' },
    });
    view.unmount();
    // Todo vuelve a como estaba
    expect(document.title).toBe('Título fijo de prueba');
    expect(staticDescription).toHaveAttribute('content', 'Descripción fija de prueba');
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.head.querySelector('meta[property="og:type"]')).toBeNull();
    expect(document.querySelector('script[type="application/ld+json"]')).toBeNull();
    staticDescription.remove();
    document.title = before.title;
  });

  it('una entrada que no existe dice que no la encontró y no toca la cabecera', async () => {
    renderPost(
      { enabled: true, load: () => Promise.resolve({ ok: true, post: null }) },
      '/blog/no-existe',
    );
    expect(await screen.findByText(blogLaneText.post.notFoundTitle)).toBeVisible();
    expect(document.querySelector('script[type="application/ld+json"]')).toBeNull();
    expect(screen.getByRole('link', { name: blogLaneText.post.backToList })).toHaveAttribute(
      'href',
      '/blog',
    );
  });

  it('un fallo ofrece reintentar', async () => {
    renderPost({ enabled: true, load: () => Promise.resolve({ ok: false, reason: 'failed' }) });
    expect((await screen.findAllByText(blogLaneText.post.errorTitle))[0]).toBeVisible();
  });

  it('con la bandera apagada lleva a la portada y no pide nada', async () => {
    const load = vi.fn();
    renderPost({ enabled: false, load });
    expect(await screen.findByTestId('where')).toHaveTextContent('/');
    expect(load).not.toHaveBeenCalled();
  });
});

describe('cabecera', () => {
  it('applyHead deja intactas las etiquetas que ya existían al deshacer', () => {
    const meta = document.createElement('meta');
    meta.setAttribute('property', 'og:description');
    meta.setAttribute('content', 'Original');
    document.head.appendChild(meta);
    const restore = applyHead({
      description: 'Nueva',
      canonical: 'https://ejemplo.mx/blog',
      ogType: 'website',
    });
    expect(meta).toHaveAttribute('content', 'Nueva');
    restore();
    expect(meta).toHaveAttribute('content', 'Original');
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    meta.remove();
  });
});

describe('editor del admin', () => {
  const draft: AdminBlogPost = {
    id: '11111111-1111-4111-8111-111111111111',
    slug: 'borrador-de-prueba',
    title: 'Borrador de prueba',
    summary: '',
    bodyMd: 'Texto de relleno',
    authorName: 'Autor de prueba',
    status: 'draft',
    publishedAt: null,
    createdAt: '2026-12-10T12:00:00.000000+00:00',
    updatedAt: '2026-12-10T12:00:00.000000+00:00',
  };
  const NEW_ID = '22222222-2222-4222-8222-222222222222';

  function fakeApi(rows: AdminBlogPost[] = [draft]) {
    const api: BlogAdminApi = {
      list: vi.fn(() => Promise.resolve({ ok: true as const, value: [...rows] })),
      save: vi.fn((id: string | null) =>
        Promise.resolve({ ok: true as const, value: id ?? NEW_ID }),
      ),
      setStatus: vi.fn(() => Promise.resolve({ ok: true as const, value: true })),
    };
    return api;
  }
  const renderAdmin = (api: BlogAdminApi, enabled = true) =>
    render(
      <MemoryRouter>
        <BlogAdminScreen api={api} enabled={enabled} />
      </MemoryRouter>,
    );
  const field = (name: string | RegExp) => screen.getByLabelText(name);

  it('con la bandera apagada no pinta ni pide nada', () => {
    const api = fakeApi();
    const { container } = renderAdmin(api, false);
    expect(container).toBeEmptyDOMElement();
    expect(api.list).not.toHaveBeenCalled();
  });

  it('lista las entradas con su estado', async () => {
    renderAdmin(fakeApi());
    expect(await screen.findByText('Borrador de prueba')).toBeVisible();
    expect(screen.getByText(blogLaneText.admin.status.draft)).toBeVisible();
  });

  it('una entrada nueva sugiere la dirección desde el título, que sigue editable, y se ve la vista previa', async () => {
    const api = fakeApi([]);
    renderAdmin(api);
    expect(await screen.findByText(blogLaneText.admin.empty)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: blogLaneText.admin.newPost }));
    fireEvent.change(field(blogLaneText.admin.form.title), {
      target: { value: 'Una entrada de prueba, ¿qué tal?' },
    });
    expect(field(blogLaneText.admin.form.slug)).toHaveValue('una-entrada-de-prueba-que-tal');
    // Al editarla a mano deja de seguir al título
    fireEvent.change(field(blogLaneText.admin.form.slug), { target: { value: 'mi-direccion' } });
    fireEvent.change(field(blogLaneText.admin.form.title), {
      target: { value: 'Otro título de prueba' },
    });
    expect(field(blogLaneText.admin.form.slug)).toHaveValue('mi-direccion');
    fireEvent.change(field(blogLaneText.admin.form.body), {
      target: { value: '# Título interno\n\nTexto con **negritas** y <b>HTML</b>' },
    });
    const preview = screen.getByRole('heading', { name: blogLaneText.admin.form.previewTitle })
      .parentElement as HTMLElement;
    expect(within(preview).getByRole('heading', { name: 'Título interno' })).toBeVisible();
    expect(preview.querySelector('strong')).toHaveTextContent('negritas');
    expect(preview.querySelector('b')).toBeNull();
    expect(preview.textContent).toContain('<b>HTML</b>');
  });

  it('guarda como borrador con los textos recortados y avisa', async () => {
    const api = fakeApi([]);
    renderAdmin(api);
    await screen.findByText(blogLaneText.admin.empty);
    fireEvent.click(screen.getByRole('button', { name: blogLaneText.admin.newPost }));
    fireEvent.change(field(blogLaneText.admin.form.title), {
      target: { value: '  Entrada de prueba  ' },
    });
    fireEvent.change(field(blogLaneText.admin.form.summary), {
      target: { value: ' Resumen de relleno ' },
    });
    fireEvent.change(field(blogLaneText.admin.form.body), {
      target: { value: 'Texto de relleno' },
    });
    fireEvent.click(screen.getByRole('button', { name: blogLaneText.admin.form.save }));
    await waitFor(() => {
      expect(api.save).toHaveBeenCalledWith(null, {
        slug: 'entrada-de-prueba',
        title: 'Entrada de prueba',
        summary: 'Resumen de relleno',
        bodyMd: 'Texto de relleno',
        authorName: blogLaneText.admin.form.authorDefault,
      });
    });
    expect(
      await screen.findByText(blogLaneText.admin.form.savedDraft('Entrada de prueba')),
    ).toBeVisible();
    // Guardar no publica
    expect(api.setStatus).not.toHaveBeenCalled();
  });

  it('no guarda con un título o una dirección que no valen y dice qué corregir', async () => {
    const api = fakeApi([]);
    renderAdmin(api);
    await screen.findByText(blogLaneText.admin.empty);
    fireEvent.click(screen.getByRole('button', { name: blogLaneText.admin.newPost }));
    fireEvent.change(field(blogLaneText.admin.form.title), { target: { value: 'Ab' } });
    fireEvent.click(screen.getByRole('button', { name: blogLaneText.admin.form.save }));
    expect(await screen.findByText(blogLaneText.admin.localErrors.title)).toBeVisible();
    expect(screen.getByText(blogLaneText.admin.localErrors.slug)).toBeVisible();
    expect(api.save).not.toHaveBeenCalled();
  });

  it('publica guardando primero, y despublica', async () => {
    const api = fakeApi();
    renderAdmin(api);
    fireEvent.click(
      await screen.findByRole('button', { name: blogLaneText.admin.edit('Borrador de prueba') }),
    );
    fireEvent.change(field(blogLaneText.admin.form.summary), {
      target: { value: 'Resumen de relleno' },
    });
    fireEvent.click(screen.getByRole('button', { name: blogLaneText.admin.form.publish }));
    // Un clic no basta, porque lo publicado se ve en el sitio
    expect(api.setStatus).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: blogLaneText.admin.form.publishConfirm.confirm }),
    );
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenCalledWith(draft.id, 'published');
    });
    expect(api.save).toHaveBeenCalledWith(
      draft.id,
      expect.objectContaining({ summary: 'Resumen de relleno', slug: 'borrador-de-prueba' }),
    );
    expect(
      await screen.findByText(blogLaneText.admin.form.published('Borrador de prueba')),
    ).toBeVisible();
    fireEvent.click(await screen.findByRole('button', { name: blogLaneText.admin.form.unpublish }));
    await waitFor(() => {
      expect(api.setStatus).toHaveBeenLastCalledWith(draft.id, 'draft');
    });
    expect(
      await screen.findByText(blogLaneText.admin.form.unpublished('Borrador de prueba')),
    ).toBeVisible();
  });

  it('una entrada publicada no deja cambiar su dirección y dice por qué, y en borrador sí', async () => {
    const api = fakeApi([
      { ...draft, status: 'published', publishedAt: '2026-12-11T12:00:00.000000+00:00' },
    ]);
    renderAdmin(api);
    fireEvent.click(
      await screen.findByRole('button', { name: blogLaneText.admin.edit('Borrador de prueba') }),
    );
    const slug = field(blogLaneText.admin.form.slug);
    expect(slug).toHaveAttribute('readonly');
    expect(slug).toHaveAccessibleDescription(
      panelsLaneText.courseAdmin.blogSlugLocked('/blog/borrador-de-prueba'),
    );
    // Cambiar el título tampoco la mueve, y lo que se guarda lleva la dirección de siempre
    fireEvent.change(field(blogLaneText.admin.form.title), { target: { value: 'Otro título' } });
    fireEvent.click(screen.getByRole('button', { name: blogLaneText.admin.form.save }));
    await waitFor(() => {
      expect(api.save).toHaveBeenCalledWith(
        draft.id,
        expect.objectContaining({ title: 'Otro título', slug: 'borrador-de-prueba' }),
      );
    });
    // De vuelta en borrador se puede cambiar
    fireEvent.click(await screen.findByRole('button', { name: blogLaneText.admin.form.unpublish }));
    await waitFor(() => {
      expect(field(blogLaneText.admin.form.slug)).not.toHaveAttribute('readonly');
    });
  });

  it('filtra por estado y dice cuando no hay ninguna', async () => {
    renderAdmin(fakeApi());
    await screen.findByText('Borrador de prueba');
    const filters = blogLaneText.admin.filters;
    fireEvent.click(screen.getByRole('button', { name: filters.published }));
    expect(screen.queryByText('Borrador de prueba')).toBeNull();
    expect(screen.getByText(blogLaneText.admin.emptyFilter.published)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: filters.draft }));
    expect(screen.getByText('Borrador de prueba')).toBeVisible();
  });

  it('cerrar con cambios sin guardar pregunta, y sin cambios cierra directo', async () => {
    renderAdmin(fakeApi());
    const edit = { name: blogLaneText.admin.edit('Borrador de prueba') };
    const close = { name: blogLaneText.admin.form.cancel };
    const { discard } = blogLaneText.admin.form;
    fireEvent.click(await screen.findByRole('button', edit));
    fireEvent.click(screen.getByRole('button', close));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.click(await screen.findByRole('button', edit));
    fireEvent.change(field(blogLaneText.admin.form.body), { target: { value: 'Otro texto' } });
    fireEvent.click(screen.getByRole('button', close));
    fireEvent.click(screen.getByRole('button', { name: discard.stay }));
    // Seguir escribiendo no envía el formulario
    expect(screen.getByRole('button', { name: blogLaneText.admin.form.save })).toBeEnabled();
    expect(field(blogLaneText.admin.form.body)).toHaveValue('Otro texto');
    fireEvent.click(screen.getByRole('button', close));
    fireEvent.click(screen.getByRole('button', { name: discard.confirm }));
    expect(await screen.findByRole('button', edit)).toBeInTheDocument();
  });

  it('guardar con la pregunta de cerrar abierta la quita, porque ya no se pierde nada', async () => {
    const api = fakeApi();
    renderAdmin(api);
    fireEvent.click(
      await screen.findByRole('button', { name: blogLaneText.admin.edit('Borrador de prueba') }),
    );
    fireEvent.change(field(blogLaneText.admin.form.body), { target: { value: 'Otro texto' } });
    fireEvent.click(screen.getByRole('button', { name: blogLaneText.admin.form.cancel }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: blogLaneText.admin.form.save }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(
      await screen.findByText(blogLaneText.admin.form.savedDraft('Borrador de prueba')),
    ).toBeVisible();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('explica el error de la base por su hint y no pierde lo escrito', async () => {
    const api = fakeApi();
    api.save = vi.fn(() =>
      Promise.resolve({
        ok: false as const,
        reason: 'invalid' as const,
        hint: 'slug_taken' as const,
      }),
    );
    renderAdmin(api);
    fireEvent.click(
      await screen.findByRole('button', { name: blogLaneText.admin.edit('Borrador de prueba') }),
    );
    fireEvent.change(field(blogLaneText.admin.form.body), {
      target: { value: 'Texto nuevo de relleno' },
    });
    fireEvent.click(screen.getByRole('button', { name: blogLaneText.admin.form.save }));
    // Se dice una sola vez, para que el lector de pantalla no lo repita
    expect(await screen.findByText(blogLaneText.admin.hints.slug_taken)).toBeVisible();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(field(blogLaneText.admin.form.body)).toHaveValue('Texto nuevo de relleno');
  });

  it('si el servidor no tiene el blog lo dice y ofrece reintentar, sin romper', async () => {
    const api = fakeApi();
    api.list = vi.fn(() => Promise.resolve({ ok: false as const, reason: 'unavailable' as const }));
    renderAdmin(api);
    expect(await screen.findByText(blogLaneText.admin.failed.unavailable)).toBeVisible();
    expect(screen.getByRole('button', { name: blogLaneText.admin.retry })).toBeVisible();
    expect(screen.getByRole('button', { name: blogLaneText.admin.newPost })).toBeVisible();
  });
});

describe('menú', () => {
  const only = (flag: string) => (name: string) => name === flag || name === 'courseArea';

  it('Blog sale en el menú del alumno solo con la bandera', () => {
    const on = navForRole('student', only('blog'));
    const off = navForRole('student', only('none'));
    expect(on.main.map((item) => item.label)).toContain(shellNavText.nav.blog);
    expect(off.main.map((item) => item.label)).not.toContain(shellNavText.nav.blog);
    const item = on.main.find((entry) => entry.label === shellNavText.nav.blog);
    expect(item?.path).toBe('/blog');
  });

  it('con la bandera Blog va al final del menú del alumno', () => {
    const labels = navForRole('student', only('blog')).main.map((item) => item.label);
    expect(labels).toEqual([
      'Inicio',
      'Tienda',
      'Mis cursos',
      'Estudio',
      'Progreso',
      'Calendario',
      'Blog',
    ]);
  });
});
