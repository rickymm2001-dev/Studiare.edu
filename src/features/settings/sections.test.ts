// Anclas de Configuración y enlaces viejos con ?seccion= (B3 del plan del cambio, comentario 5)
import { describe, expect, it } from 'vitest';
import { SCREENS } from '@/app/screens';
import {
  INVOICES_ANCHOR,
  invoicesPath,
  leavesSettingsTab,
  legacyRedirect,
  requestedCard,
  requestedSection,
  requestedTab,
  scrollTarget,
  settingsPath,
} from './sections';

describe('secciones de Configuración', () => {
  it('cada sección tiene su ancla en español', () => {
    expect(settingsPath()).toBe(SCREENS.settings.path);
    expect(settingsPath('privacidad')).toBe(`${SCREENS.settings.path}#privacidad`);
  });

  it('las pestañas de antes llevan a su sección y el ancla manda sobre ellas', () => {
    expect(requestedSection('', 'account')).toBe('perfil');
    expect(requestedSection('', 'appearance')).toBe('apariencia');
    expect(requestedSection('', 'privacy')).toBe('privacidad');
    expect(requestedSection('#apariencia', 'privacy')).toBe('apariencia');
    expect(requestedSection('#perfil', null)).toBe('perfil');
    expect(requestedSection('', null)).toBeNull();
    expect(requestedSection('#otra', 'nada')).toBeNull();
  });

  it('la tarjeta Facturas tiene su ancla, que abre Perfil y lleva la vista a la tarjeta', () => {
    expect(invoicesPath()).toBe(`${SCREENS.settings.path}#facturas`);
    expect(requestedSection('#facturas', null)).toBe('perfil');
    expect(requestedCard('#facturas')).toBe(INVOICES_ANCHOR);
    // Una sección no es una tarjeta, y un ancla mal escrita no rompe nada
    expect(requestedCard('#perfil')).toBeNull();
    expect(requestedCard('')).toBeNull();
    expect(requestedCard('#%E0%A4%A')).toBeNull();
    expect(requestedSection('#%E0%A4%A', null)).toBeNull();

    const card = { id: 'tarjeta' } as unknown as Element;
    const section = { id: 'seccion' } as unknown as Element;
    const page = (withCard: boolean) => ({
      getElementById: (id: string) =>
        id === INVOICES_ANCHOR ? (withCard ? card : null) : id === 'perfil' ? section : null,
    });
    expect(scrollTarget(page(true), INVOICES_ANCHOR, 'perfil')).toBe(card);
    // Sin la cuenta de la nube la tarjeta no existe y el alumno queda en Perfil
    expect(scrollTarget(page(false), INVOICES_ANCHOR, 'perfil')).toBe(section);
    expect(scrollTarget(page(true), null, 'perfil')).toBe(section);
    expect(scrollTarget(page(true), null, null)).toBeNull();
  });

  it('en pregrado cada ancla abre su pestaña, y Carga diaria y Facturas están en Perfil', () => {
    expect(requestedTab('', null)).toBe('perfil');
    expect(requestedTab('#carga', null)).toBe('perfil');
    expect(requestedTab('#facturas', null)).toBe('perfil');
    expect(requestedTab('#otra', 'nada')).toBe('perfil');
    expect(requestedTab('#privacidad', null)).toBe('privacidad');
    expect(requestedTab('', 'appearance')).toBe('apariencia');
  });

  it('dejar la pestaña es cambiar de pantalla o de pestaña, no ir a una tarjeta de la misma', () => {
    const at = (pathname: string, hash = '', search = '') => ({ pathname, hash, search });
    const path = SCREENS.settings.path;
    expect(leavesSettingsTab(at(path), at(path, '#facturas'))).toBe(false);
    expect(leavesSettingsTab(at(path), at(path, '#privacidad'))).toBe(true);
    expect(leavesSettingsTab(at(path), at(path, '', '?seccion=privacy'))).toBe(true);
    expect(leavesSettingsTab(at(path), at('/'))).toBe(true);
  });

  it('Estudio manda a Ajustes del repaso, Pomodoro a su parte del panel y lo demás se queda', () => {
    expect(legacyRedirect('study')).toBe(`${SCREENS.review.path}?ajustes=1`);
    expect(legacyRedirect('pomodoro')).toBe(`${SCREENS.review.path}?ajustes=pomodoro`);
    expect(legacyRedirect('account')).toBeNull();
    expect(legacyRedirect(null)).toBeNull();
    // Un nombre que existe en cualquier objeto no es una pestaña de antes
    expect(legacyRedirect('constructor')).toBeNull();
    expect(requestedSection('', 'constructor')).toBeNull();
  });
});
