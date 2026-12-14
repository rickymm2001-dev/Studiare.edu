// @vitest-environment jsdom
// La sección Todo tu estudio en una sola pantalla de la portada. La imagen existe en public/portada/capturas, tiene
// su texto alternativo y su leyenda de muestra, y la sección no enseña ningún precio
import { existsSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { landingLaneText } from '@/i18n/lanes/landing';
import { CLASS_VIEW_SHOT } from './classViewShot';
import { ScreensSection } from './ScreensSection';

afterEach(cleanup);
const text = landingLaneText.pregrado.screens;

describe('ScreensSection', () => {
  it('pinta el título, el texto y la imagen de la clase con sus medidas', () => {
    render(<ScreensSection />);
    const section = screen.getByRole('region', { name: text.title });
    expect(within(section).getByText(text.intro)).toBeVisible();
    const image = within(section).getByRole('img', { name: text.alt });
    expect(image).toHaveAttribute(
      'src',
      expect.stringContaining(`portada/capturas/${CLASS_VIEW_SHOT.file}`),
    );
    expect(image).toHaveAttribute('width', String(CLASS_VIEW_SHOT.width));
    expect(image).toHaveAttribute('height', String(CLASS_VIEW_SHOT.height));
    expect(image).toHaveAttribute('loading', 'lazy');
  });

  it('dice a la vista que la imagen es una muestra', () => {
    render(<ScreensSection />);
    expect(screen.getByText(text.note)).toBeVisible();
  });

  it('ni los textos ni la sección escriben un precio', () => {
    const { container } = render(<ScreensSection />);
    expect(container.textContent).not.toMatch(/\$\s?\d|\d\s?(MXN|pesos)/i);
  });

  it('la imagen existe en public/portada/capturas', () => {
    expect(CLASS_VIEW_SHOT.file).toMatch(/^[a-z0-9-]+\.webp$/);
    expect(
      existsSync(path.resolve(process.cwd(), 'public/portada/capturas', CLASS_VIEW_SHOT.file)),
    ).toBe(true);
  });
});
