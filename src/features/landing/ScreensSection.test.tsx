// @vitest-environment jsdom
// La sección de capturas reales de la portada. Cada captura del manifiesto existe en public/portada/capturas y tiene
// su texto, y la sección no enseña ningún precio
import { existsSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { landingLaneText } from '@/i18n/lanes/landing';
import manifest from './realScreens.json';
import { ScreensSection } from './ScreensSection';

afterEach(cleanup);
const text = landingLaneText.pregrado.screens;

describe('ScreensSection', () => {
  it('pinta cada captura con su texto alternativo, sus medidas y su pie', () => {
    render(<ScreensSection />);
    const section = screen.getByRole('region', { name: text.title });
    const images = within(section).getAllByRole('img');
    expect(images).toHaveLength(manifest.shots.length);
    for (const shot of manifest.shots) {
      const copy = text.shots[shot.id as keyof typeof text.shots];
      const image = within(section).getByRole('img', { name: copy.alt });
      expect(image).toHaveAttribute(
        'src',
        expect.stringContaining(`portada/capturas/${shot.file}`),
      );
      expect(image).toHaveAttribute('width', String(shot.width));
      expect(image).toHaveAttribute('height', String(shot.height));
      expect(image).toHaveAttribute('loading', 'lazy');
      expect(within(section).getByText(copy.caption)).toBeVisible();
    }
  });

  it('dice de qué fecha son las capturas', () => {
    render(<ScreensSection capturedOn="2026-12-11" />);
    expect(screen.getByText(text.capturedNote('11 de diciembre de 2026'))).toBeVisible();
  });

  it('sin capturas, o con una que no tiene texto, no pinta de más', () => {
    const { container, rerender } = render(<ScreensSection shots={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <ScreensSection shots={[{ id: 'desconocida', file: 'x.webp', width: 10, height: 10 }]} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('ni los textos ni la sección escriben un precio', () => {
    const { container } = render(<ScreensSection />);
    expect(container.textContent).not.toMatch(/\$\s?\d|\d\s?(MXN|pesos)/i);
  });
});

describe('el manifiesto de capturas reales', () => {
  it('cada captura existe en public/portada/capturas, con medidas y texto', () => {
    expect(manifest.shots.length).toBeGreaterThan(0);
    expect(manifest.capturedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const shot of manifest.shots) {
      expect(Object.hasOwn(text.shots, shot.id), shot.id).toBe(true);
      expect(shot.file).toMatch(/^[a-z0-9-]+\.webp$/);
      expect(shot.width).toBeGreaterThan(0);
      expect(shot.height).toBeGreaterThan(0);
      expect(
        existsSync(path.resolve(process.cwd(), 'public/portada/capturas', shot.file)),
        shot.file,
      ).toBe(true);
    }
  });
});
