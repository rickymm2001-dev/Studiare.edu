import { describe, expect, it } from 'vitest';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { INVITE_LANDING_PREFIX, inviteRoutes, referralsRoutes } from './referrals';

describe('rutas del carril Referidos (E1)', () => {
  it('Invitar y el enlace que se comparte cuelgan del marco, con carga diferida', () => {
    expect(inviteRoutes.map((route) => route.path)).toEqual([
      referralsLaneText.paths.invite,
      referralsLaneText.paths.inviteLanding,
    ]);
    for (const route of inviteRoutes) expect(typeof route.lazy).toBe('function');
  });

  it('el enlace usa el prefijo público', () => {
    expect(referralsLaneText.paths.inviteLanding.startsWith(INVITE_LANDING_PREFIX)).toBe(true);
  });

  it('en la construcción de pregrado las rutas están registradas', () => {
    expect(referralsRoutes).toEqual(inviteRoutes);
  });
});
