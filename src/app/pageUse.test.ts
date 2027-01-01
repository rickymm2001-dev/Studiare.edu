// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  countAsReopened,
  hasUnfinishedText,
  pageTouched,
  resetPageUseForTests,
  watchPageUse,
} from './pageUse';

beforeEach(() => {
  watchPageUse('');
});
afterEach(() => {
  resetPageUseForTests();
  document.body.replaceChildren();
});

function field(tag: 'input' | 'textarea', value: string, type?: string): HTMLInputElement {
  const element = document.createElement(tag) as HTMLInputElement;
  if (type) element.type = type;
  document.body.append(element);
  element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  return element;
}

describe('si la persona ya usó la página', () => {
  it('recién abierta no la ha usado', () => {
    expect(pageTouched()).toBe(false);
  });

  it.each(['pointerdown', 'keydown', 'wheel', 'input'])('%s cuenta como usarla', (type) => {
    document.body.dispatchEvent(new Event(type, { bubbles: true }));
    expect(pageTouched()).toBe(true);
  });

  it('la tecla con la que recargó, todavía apretada, no cuenta', () => {
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'F5', repeat: true, bubbles: true }),
    );
    expect(pageTouched()).toBe(false);
  });

  it.each([
    '#access_token=abc&type=recovery',
    '?code=abc',
    '?token_hash=abc&type=email',
    '?ref=x#refresh_token=abc',
  ])('quien llega con un código de una sola vez (%s) ya va a media entrada', (address) => {
    watchPageUse(address);
    expect(pageTouched()).toBe(true);
  });

  it('una dirección normal con parámetros no cuenta', () => {
    watchPageUse('?ref=AMIGA&materia=anatomia#unidad');
    expect(pageTouched()).toBe(false);
  });

  it('volver después de un buen rato cuenta como abrir de nuevo', () => {
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    countAsReopened();
    expect(pageTouched()).toBe(false);
  });
});

describe('texto a medio escribir', () => {
  it('lo hay mientras el campo siga en la pantalla y tenga algo', () => {
    const note = field('textarea', 'El nervio vago');
    expect(hasUnfinishedText()).toBe(true);
    // Sigue contando aunque la persona vuelva después de un rato
    countAsReopened();
    expect(hasUnfinishedText()).toBe(true);
    note.value = '';
    expect(hasUnfinishedText()).toBe(false);
    note.value = 'otra vez';
    note.remove();
    expect(hasUnfinishedText()).toBe(false);
  });

  it('también en un editor de texto con formato', () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'Plexo braquial';
    document.body.append(editor);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    expect(hasUnfinishedText()).toBe(true);
  });

  it('un campo que ya traía texto y nadie tocó no cuenta, ni un buscador', () => {
    const filled = document.createElement('input');
    filled.value = 'Ana';
    document.body.append(filled);
    field('input', 'histología', 'search');
    expect(hasUnfinishedText()).toBe(false);
  });
});
