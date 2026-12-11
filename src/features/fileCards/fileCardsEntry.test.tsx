// @vitest-environment jsdom
// La entrada a Tarjetas desde tus archivos. Su ruta con carga diferida en la construcción de pregrado, y su pestaña de
// Estudio solo con la bandera fileCards
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { contentRoutes, fileCardsRoutes } from '@/app/routes/content';
import { writeStoredFlags } from '@/config/featureFlags';
import { fileCardsLaneText } from '@/i18n/lanes/fileCards';
import { StudyTabs } from '../review/StudyTabs';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('ruta', () => {
  it('registra la dirección con carga diferida y la incluye en pregrado', () => {
    expect(fileCardsRoutes.map((route) => route.path)).toEqual([fileCardsLaneText.paths.index]);
    // Las pruebas corren con la audiencia de pregrado por omisión
    for (const route of fileCardsRoutes) expect(contentRoutes).toContain(route);
  });

  it('carga su pantalla', async () => {
    const lazy = fileCardsRoutes[0]?.lazy as () => Promise<{ Component: { name: string } }>;
    expect((await lazy()).Component.name).toBe('FileCardsScreen');
  }, 30_000);
});

describe('pestaña de Estudio', () => {
  const tab = () => screen.queryByRole('link', { name: fileCardsLaneText.tab });

  it('apagada no aparece', () => {
    render(
      <MemoryRouter>
        <StudyTabs />
      </MemoryRouter>,
    );
    expect(tab()).toBeNull();
  });

  it('prendida aparece y lleva a su dirección', () => {
    writeStoredFlags({ fileCards: true });
    render(
      <MemoryRouter initialEntries={[fileCardsLaneText.paths.index]}>
        <StudyTabs />
      </MemoryRouter>,
    );
    expect(tab()).toHaveAttribute('href', fileCardsLaneText.paths.index);
    expect(tab()).toHaveAttribute('aria-current', 'page');
  });
});
