// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  RETURN_PATH_KEY,
  RETURN_PATH_TTL_MS,
  clearReturnPath,
  forgetOriginPath,
  noteVisitedPath,
  originPath,
  peekReturnPath,
  rememberReturnPath,
  returnPathFromState,
  safeReturnPath,
  takeReturnPath,
} from './returnPath';

beforeEach(() => {
  localStorage.clear();
  clearReturnPath();
  forgetOriginPath();
});
afterEach(() => {
  localStorage.clear();
});

describe('safeReturnPath', () => {
  it('acepta rutas internas con consulta y fragmento', () => {
    expect(safeReturnPath('/clases/abc')).toBe('/clases/abc');
    expect(safeReturnPath('/tienda?curso=2#precio')).toBe('/tienda?curso=2#precio');
  });
  it('rechaza lo que no es una ruta interna', () => {
    for (const bad of [
      '//evil.com',
      '///evil.com',
      '/\\evil.com',
      'https://evil.com',
      'javascript:alert(1)',
      'evil.com',
      '',
      '/a\nb',
      '/a\u0000b',
      `/${'x'.repeat(500)}`,
      null,
      undefined,
      42,
    ]) {
      expect(safeReturnPath(bad)).toBeNull();
    }
  });
  it('no regresa a la raíz ni a las pantallas de acceso', () => {
    expect(safeReturnPath('/')).toBeNull();
    expect(safeReturnPath('/acceso/entrar')).toBeNull();
    expect(safeReturnPath('/portada')).toBeNull();
    expect(safeReturnPath('/portada#preguntas')).toBeNull();
    expect(safeReturnPath('/acceso/registro?x=1')).toBeNull();
    expect(safeReturnPath('/bienvenida/crear-contrasena')).toBeNull();
  });
});

describe('returnPathFromState', () => {
  it('lee una ruta o un objeto de location, y descarta lo demás', () => {
    expect(returnPathFromState({ from: '/clases/x' })).toBe('/clases/x');
    expect(returnPathFromState({ from: { pathname: '/clases/x', search: '?a=1', hash: '' } })).toBe(
      '/clases/x?a=1',
    );
    expect(returnPathFromState({ from: '//evil.com' })).toBeNull();
    expect(returnPathFromState({ from: { pathname: 'https://evil.com' } })).toBeNull();
    expect(returnPathFromState(null)).toBeNull();
    expect(returnPathFromState({ email: 'a@b.mx' })).toBeNull();
  });
});

describe('origen en memoria', () => {
  it('solo anota rutas que sirven y las de acceso no lo borran', () => {
    expect(originPath()).toBeNull();
    noteVisitedPath('/clases/x');
    noteVisitedPath('/acceso/registro');
    noteVisitedPath('/');
    expect(originPath()).toBe('/clases/x');
  });
});

describe('ruta pendiente', () => {
  it('se guarda, se lee sin borrar y se toma una sola vez', () => {
    rememberReturnPath('/clases/x', 1_000);
    expect(peekReturnPath(2_000)).toBe('/clases/x');
    expect(peekReturnPath(2_000)).toBe('/clases/x');
    expect(takeReturnPath(2_000)).toBe('/clases/x');
    expect(takeReturnPath(2_000)).toBeNull();
  });
  it('caduca en una hora', () => {
    rememberReturnPath('/clases/x', 1_000);
    expect(peekReturnPath(1_000 + RETURN_PATH_TTL_MS + 1)).toBeNull();
  });
  it('guardar algo que no sirve borra lo anterior', () => {
    rememberReturnPath('/clases/x');
    rememberReturnPath(null);
    expect(peekReturnPath()).toBeNull();
    rememberReturnPath('/clases/x');
    rememberReturnPath('//evil.com');
    expect(peekReturnPath()).toBeNull();
  });
  it('una ruta externa escrita a mano en el almacenamiento no se usa', () => {
    localStorage.setItem(RETURN_PATH_KEY, JSON.stringify({ path: '//evil.com', at: Date.now() }));
    expect(peekReturnPath()).toBeNull();
    localStorage.setItem(RETURN_PATH_KEY, 'no es json');
    expect(peekReturnPath()).toBeNull();
  });
});
