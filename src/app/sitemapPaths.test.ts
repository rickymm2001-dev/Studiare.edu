// El mapa del sitio (scripts/site-files.ts) corre también en Node sin Vite, así que lleva sus rutas escritas y no
// importadas de la app. Aquí se revisa que sean las mismas que usa la app y que /blog siga a su bandera
import { describe, expect, it } from 'vitest';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { isPublicScreenPath, screenPath } from '@/app/screens';
import { FEATURE_FLAGS } from '@/config/featureFlags';
import { blogPaths } from '@/i18n/lanes/publicPaths';
import { catalogPath } from '@/features/store/paths';
import {
  SITEMAP_BLOG_PATH,
  SITEMAP_LISTS_BLOG,
  SITEMAP_PREGRADO_PATHS,
  sitemapPaths,
} from '../../scripts/site-files.ts';

describe('rutas del mapa del sitio contra las de la app', () => {
  it('las rutas de pregrado son la tienda de cursos y las tres páginas legales', () => {
    expect([...SITEMAP_PREGRADO_PATHS]).toEqual([
      catalogPath,
      screenPath('privacyNotice'),
      screenPath('terms'),
      LEGAL_REFUNDS_PATH,
    ]);
  });

  it('todas se abren sin sesión', () => {
    for (const path of sitemapPaths('pregrado', true)) {
      expect(path === screenPath('home') || isPublicScreenPath(path), path).toBe(true);
    }
  });

  it('/blog se anuncia solo si la bandera blog nace prendida en producción', () => {
    // Con la bandera apagada /blog lleva a la portada, y el sitemap anunciaría una página que no existe. Si esta
    // prueba falla es que cambió el valor de producción de la bandera, y SITEMAP_LISTS_BLOG debe cambiar con él
    expect(SITEMAP_LISTS_BLOG).toBe(FEATURE_FLAGS.blog.defaults.production);
    expect(SITEMAP_BLOG_PATH).toBe(blogPaths.index);
    expect(sitemapPaths('pregrado').includes(SITEMAP_BLOG_PATH)).toBe(SITEMAP_LISTS_BLOG);
  });
});
