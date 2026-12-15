// @vitest-environment jsdom
// Prueba de palabras de la construcción de pregrado (G1, criterio de terminado del plan de pregrado). Recorre
// lo que ve un alumno, la portada sin sesión y las pantallas con sesión, y falla si encuentra ENARM,
// residencia o especialidad en el texto visible. Con VITE_AUDIENCE=enarm no corre, porque esa construcción
// sí habla del ENARM. Lo que NO cubre está en SIN_COBERTURA, y lo repite el informe del bloque
import 'fake-indexeddb/auto';
import { cleanup, render, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applySiteMetadata } from '../../scripts/site-files.ts';
import { isPregradoBuild } from '@/config/audience';
import { DataProvider } from '@/data/DataProvider';
import { changePlan } from '@/data/usecases/subscription';
import { DEFAULT_PREFERENCES, usePreferences } from './preferences';
import { routes } from './router';
import { renderApp, resetApp, type RenderedApp } from './testing/renderApp';

/** Lo que no debe verse en pregrado. Incluye subespecialidad, que contiene especialidad */
const BANNED = /enarm|residen|especialidad/i;

/** Las pantallas del alumno con sesión que recorre la prueba, con su ruta */
const STUDENT_PATHS = [
  '/',
  '/bienvenida',
  '/repasar',
  '/progreso',
  '/mazos',
  '/mazos/explorar',
  '/apuntes',
  '/calendario',
  '/configuracion',
  '/cuenta/compras',
  '/rol',
  '/cursos',
] as const;

/** Las pantallas del ENARM que un alumno pudo guardar. En pregrado llevan a otra, que tampoco habla de él */
const REDIRECTED_PATHS = [
  ['/suscripcion', '/cuenta/compras'],
  ['/encuesta', '/'],
] as const;

/** Las que cambian con un plan de pago */
const PAID_PATHS = [
  '/',
  '/apuntes',
  '/mazos',
  '/repasar',
  '/progreso',
  '/calendario',
  '/configuracion',
] as const;

/** Pantallas públicas sin sesión, además de la portada */
const PUBLIC_PATHS = [
  '/acceso/registro',
  '/acceso/entrar',
  '/acceso/recuperar',
  '/cursos',
  '/cursos/materia-uno/bloque-a',
] as const;

/**
 * Lo que esta prueba no alcanza a ver. Se dice aquí para no darlo por cubierto
 * - Aviso de privacidad y términos, que reescribe otro bloque (G2)
 * - Estados que piden datos que el entorno de pruebas no siembra, como el panel con meses de historial,
 *   las tarjetas de un mazo con contenido, un video o un cuestionario, que construyen otros bloques
 * - El área de administración, que no es del alumno
 * - Los correos y los textos que salen del servidor
 * - La página de registro anticipado (/proximamente), que a propósito pregunta si el curso le sirve para la
 *   residencia y qué especialidad le interesa. Lo pidió Ricardo el 2026-12-10
 */
export const SIN_COBERTURA = [
  'aviso de privacidad y términos (G2)',
  'pantallas con datos que no se siembran aquí, como mazos con contenido o meses de historial',
  'área de administración',
  'correos y textos del servidor',
  'la página de registro anticipado, que por pedido de Ricardo (2026-12-10) pregunta por la residencia y la especialidad de interés',
] as const;

function hitsIn(text: string): string[] {
  return [...text.matchAll(new RegExp(`.{0,40}(?:${BANNED.source}).{0,40}`, 'gi'))].map(
    (match) => match[0],
  );
}

const visibleText = () => document.body.textContent;

async function settled() {
  await waitFor(() => {
    expect(visibleText().length).toBeGreaterThan(60);
  });
  await new Promise((resolve) => setTimeout(resolve, 800));
}

/** jsdom no trae ResizeObserver y el selector de rol lo pide */
class NoResizeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

let app: RenderedApp | undefined;
afterEach(async () => {
  vi.unstubAllGlobals();
  cleanup();
  await resetApp(app?.api);
  app = undefined;
  usePreferences.setState(DEFAULT_PREFERENCES);
});

describe.runIf(isPregradoBuild())('pregrado no habla del ENARM en lo visible (G1)', () => {
  it('index.html y la marca, que son lo que ven Google, WhatsApp y el manifest', () => {
    const html = applySiteMetadata(readFileSync(resolve(process.cwd(), 'index.html'), 'utf8'), {
      site: 'https://studiare.example',
      base: '/',
    });
    expect(hitsIn(html).join(' | ')).toBe('');
  });

  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', NoResizeObserver);
  });

  async function openSignedOut(path: string) {
    const router = createMemoryRouter(routes, { initialEntries: [path] });
    render(
      <DataProvider kind="real">
        <RouterProvider router={router} />
      </DataProvider>,
    );
    await settled();
  }

  it('la portada de venta sin sesión', async () => {
    await openSignedOut('/');
    expect(hitsIn(visibleText()).join(' | ')).toBe('');
  }, 60_000);

  for (const path of PUBLIC_PATHS) {
    it(`${path} sin sesión`, async () => {
      await openSignedOut(path);
      expect(hitsIn(visibleText()).join(' | ')).toBe('');
    }, 60_000);
  }

  for (const path of STUDENT_PATHS) {
    it(`${path} con sesión`, async () => {
      app = await renderApp(path);
      await settled();
      expect(hitsIn(visibleText()).join(' | ')).toBe('');
    }, 60_000);
  }

  for (const [from, to] of REDIRECTED_PATHS) {
    it(`${from} con sesión lleva a ${to}`, async () => {
      app = await renderApp(from);
      await settled();
      expect(app.router.state.location.pathname).toBe(to);
      expect(hitsIn(visibleText()).join(' | ')).toBe('');
    }, 60_000);
  }

  // Con un plan de pago se abren las herramientas que Gratis esconde, como Apuntes completo
  for (const path of PAID_PATHS) {
    it(`${path} con sesión y un plan de pago`, async () => {
      app = await renderApp(path, {
        seed: async (api, user) => {
          await changePlan(api, user, 'annual');
        },
      });
      await settled();
      expect(hitsIn(visibleText()).join(' | ')).toBe('');
    }, 60_000);
  }
});
