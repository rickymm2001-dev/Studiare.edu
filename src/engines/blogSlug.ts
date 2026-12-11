// Dirección corta de una entrada del blog (docs/BLOG.md). Función pura. La base exige de 3 a 80 caracteres, letras
// minúsculas sin acentos, números y guiones sueltos, sin guion al inicio, al final ni doble. Aquí se sugiere una desde el
// título, y quien edita la puede cambiar. La base vuelve a validarla

export const BLOG_SLUG_MIN = 3;
export const BLOG_SLUG_MAX = 80;
export const BLOG_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Si la dirección tiene la forma que acepta la base */
export function isValidBlogSlug(slug: string): boolean {
  return (
    slug.length >= BLOG_SLUG_MIN && slug.length <= BLOG_SLUG_MAX && BLOG_SLUG_PATTERN.test(slug)
  );
}

/**
 * La dirección sugerida para un título. Sin acentos ni eñes, en minúsculas, con guiones en lugar de lo que no sea
 * letra o número, y cortada en un guion si pasa del máximo. Puede quedar vacía o corta si el título casi no trae letras
 */
export function suggestBlogSlug(title: string): string {
  const flat = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (flat.length <= BLOG_SLUG_MAX) return flat;
  const cut = flat.slice(0, BLOG_SLUG_MAX);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash >= BLOG_SLUG_MIN ? cut.slice(0, lastDash) : cut).replace(/-+$/g, '');
}
