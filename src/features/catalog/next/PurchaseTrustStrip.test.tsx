// @vitest-environment jsdom
// La franja del pie de la tienda. Nunca promete acceso inmediato y solo pinta los medios de pago prendidos
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { courseCatalogLaneText } from '@/i18n/lanes/courseCatalog';
import { subjectLook } from './subjectLook';
import { PurchaseTrustStrip } from './PurchaseTrustStrip';

afterEach(cleanup);
const text = courseCatalogLaneText.trust;
const methods = () => screen.queryByRole('group', { name: text.methods });

describe('Franja de pago seguro', () => {
  it('dice pago seguro y acceso al confirmarse el pago, sin prometer acceso inmediato', () => {
    render(<PurchaseTrustStrip mercadoPago wallets invite={false} />);
    expect(screen.getByText('Pago seguro')).toBeVisible();
    expect(screen.getByText('Acceso en cuanto se confirma tu pago')).toBeVisible();
    expect(document.body.textContent).not.toMatch(/inmediat/i);
  });

  it('con las dos banderas apagadas no nombra ningún medio de pago', () => {
    render(<PurchaseTrustStrip mercadoPago={false} wallets={false} invite={false} />);
    expect(methods()).toBeNull();
  });

  it('cada bandera prende solo sus marcas', () => {
    const only = render(<PurchaseTrustStrip mercadoPago wallets={false} invite={false} />);
    const mercadoPago = methods()?.childElementCount ?? 0;
    expect(mercadoPago).toBe(1);
    only.unmount();
    render(<PurchaseTrustStrip mercadoPago wallets invite={false} />);
    expect(methods()?.childElementCount).toBeGreaterThan(mercadoPago);
  });

  it('sin sesión no sale el renglón para invitar', () => {
    render(<PurchaseTrustStrip mercadoPago wallets invite />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Aspecto de cada materia', () => {
  it('Anatomía II no toma el icono de Anatomía, y una materia nueva trae uno por omisión', () => {
    expect(subjectLook('anatomia-ii').icon).not.toBe(subjectLook('anatomia').icon);
    expect(subjectLook('materia-nueva').icon).toBeDefined();
  });
});
