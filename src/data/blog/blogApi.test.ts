import { describe, expect, it, vi } from 'vitest';
import {
  listAdminBlogPosts,
  loadBlogPost,
  loadBlogPosts,
  saveBlogPost,
  setBlogPostStatus,
  type BlogCloud,
} from './blogApi';

const cloudWith = (reply: { data?: unknown; error?: unknown }) => {
  const rpc = vi.fn(() => Promise.resolve({ data: null, error: null, ...reply }));
  return { cloud: { rpc } as unknown as BlogCloud, rpc };
};

// Todo es de relleno y de prueba
const card = {
  slug: 'entrada-de-prueba',
  title: 'Entrada de prueba',
  summary: 'Resumen de relleno',
  author_name: 'Autor de prueba',
  published_at: '2026-12-10T12:00:00.123456+00:00',
};
const ID = '11111111-1111-4111-8111-111111111111';

describe('lectura pública', () => {
  it('pide la página con el límite y la fecha, y devuelve las tarjetas', async () => {
    const { cloud, rpc } = cloudWith({ data: [card] });
    const result = await loadBlogPosts(cloud, { limit: 5, before: '2026-12-11T00:00:00+00:00' });
    expect(rpc).toHaveBeenCalledWith('public_blog_posts', {
      p_limit: 5,
      p_before: '2026-12-11T00:00:00+00:00',
    });
    expect(result).toEqual({
      ok: true,
      posts: [
        {
          slug: 'entrada-de-prueba',
          title: 'Entrada de prueba',
          summary: 'Resumen de relleno',
          authorName: 'Autor de prueba',
          publishedAt: card.published_at,
        },
      ],
    });
  });

  it('sin datos es una lista vacía', async () => {
    expect(await loadBlogPosts(cloudWith({ data: null }).cloud)).toEqual({ ok: true, posts: [] });
  });

  it('una respuesta con otra forma o una dirección rara es un fallo', async () => {
    expect(await loadBlogPosts(cloudWith({ data: [{ ...card, slug: 'Mal Slug' }] }).cloud)).toEqual(
      {
        ok: false,
        reason: 'failed',
      },
    );
    expect(await loadBlogPosts(cloudWith({ data: [{ slug: 'x' }] }).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('la función que no existe en la base es unavailable y otro error es failed', async () => {
    expect(
      await loadBlogPosts(cloudWith({ error: { code: 'PGRST202', message: 'no existe' } }).cloud),
    ).toEqual({ ok: false, reason: 'unavailable' });
    expect(
      await loadBlogPost(
        cloudWith({ error: { code: 'PGRST202', message: 'no existe' } }).cloud,
        'a-b-c',
      ),
    ).toEqual({ ok: false, reason: 'unavailable' });
    expect(await loadBlogPosts(cloudWith({ error: { code: '500', message: 'x' } }).cloud)).toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('una red caída no lanza', async () => {
    const cloud = { rpc: () => Promise.reject(new Error('sin red')) } as unknown as BlogCloud;
    expect(await loadBlogPosts(cloud)).toEqual({ ok: false, reason: 'failed' });
    expect(await loadBlogPost(cloud, 'a-b-c')).toEqual({ ok: false, reason: 'failed' });
  });

  it('una entrada trae su cuerpo, y sin renglones es null', async () => {
    const full = { ...card, body_md: 'Texto de relleno', updated_at: card.published_at };
    const { cloud, rpc } = cloudWith({ data: [full] });
    const result = await loadBlogPost(cloud, 'entrada-de-prueba');
    expect(rpc).toHaveBeenCalledWith('public_blog_post', { p_slug: 'entrada-de-prueba' });
    expect(result).toMatchObject({
      ok: true,
      post: { bodyMd: 'Texto de relleno', title: 'Entrada de prueba' },
    });
    expect(await loadBlogPost(cloudWith({ data: [] }).cloud, 'no-existe')).toEqual({
      ok: true,
      post: null,
    });
  });
});

describe('lo del admin', () => {
  const row = {
    id: ID,
    slug: 'entrada-de-prueba',
    title: 'Entrada de prueba',
    summary: '',
    body_md: 'Texto de relleno',
    author_name: 'Autor de prueba',
    status: 'draft',
    published_at: null,
    created_at: card.published_at,
    updated_at: card.published_at,
  };

  it('lista las entradas con su estado', async () => {
    const result = await listAdminBlogPosts(cloudWith({ data: [row] }).cloud);
    expect(result).toMatchObject({
      ok: true,
      value: [{ id: ID, status: 'draft', publishedAt: null, bodyMd: 'Texto de relleno' }],
    });
    expect(
      await listAdminBlogPosts(cloudWith({ data: [{ ...row, status: 'otra' }] }).cloud),
    ).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });

  it('guarda con los nombres de la función y devuelve el id', async () => {
    const { cloud, rpc } = cloudWith({ data: ID });
    const input = {
      slug: 'entrada-de-prueba',
      title: 'Entrada de prueba',
      summary: 'Resumen',
      bodyMd: 'Texto',
      authorName: 'Autor de prueba',
    };
    expect(await saveBlogPost(cloud, null, input)).toEqual({ ok: true, value: ID });
    expect(rpc).toHaveBeenCalledWith('admin_save_blog_post', {
      p_id: null,
      p_slug: 'entrada-de-prueba',
      p_title: 'Entrada de prueba',
      p_summary: 'Resumen',
      p_body: 'Texto',
      p_author: 'Autor de prueba',
    });
    expect(await saveBlogPost(cloudWith({ data: 'no es un id' }).cloud, null, input)).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });

  it('traduce los errores de la base y su hint', async () => {
    const input = { slug: 'a-b-c', title: 'Titulo', summary: '', bodyMd: '', authorName: 'Autor' };
    const failing = (error: unknown) => cloudWith({ error }).cloud;
    expect(
      await saveBlogPost(
        failing({
          code: '22023',
          message: 'Esa dirección ya la usa otra entrada',
          hint: 'slug_taken',
        }),
        null,
        input,
      ),
    ).toEqual({
      ok: false,
      reason: 'invalid',
      hint: 'slug_taken',
      message: 'Esa dirección ya la usa otra entrada',
    });
    // Un hint que no se conoce no se cuela
    expect(
      await saveBlogPost(failing({ code: '22023', message: 'x', hint: 'inventado' }), null, input),
    ).toEqual({ ok: false, reason: 'invalid', message: 'x' });
    expect(await saveBlogPost(failing({ code: '42501', message: 'x' }), null, input)).toEqual({
      ok: false,
      reason: 'not_admin',
    });
    expect(await saveBlogPost(failing({ code: '28000', message: 'x' }), null, input)).toEqual({
      ok: false,
      reason: 'no_session',
    });
    expect(await saveBlogPost(failing({ message: 'Failed to fetch' }), null, input)).toEqual({
      ok: false,
      reason: 'network',
    });
    expect(await saveBlogPost(failing({ code: 'PGRST202', message: 'x' }), null, input)).toEqual({
      ok: false,
      reason: 'unavailable',
    });
    expect(await listAdminBlogPosts(failing({ code: 'PGRST202', message: 'x' }))).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('publica y despublica, y devuelve si cambió algo', async () => {
    const { cloud, rpc } = cloudWith({ data: true });
    expect(await setBlogPostStatus(cloud, ID, 'published')).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledWith('admin_set_blog_post_status', {
      p_id: ID,
      p_status: 'published',
    });
    expect(await setBlogPostStatus(cloudWith({ data: 'sí' }).cloud, ID, 'draft')).toEqual({
      ok: false,
      reason: 'unknown',
    });
  });
});
