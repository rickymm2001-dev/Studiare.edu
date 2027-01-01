// @vitest-environment jsdom
// Los datos de una solicitud contra la regla de Configuración. Las reglas de aquí son distintas de las que trae la base al
// empezar, para que una cifra escrita en el código se note
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { RefundFacts } from './RefundFacts';
import { request } from './refundFakes';
import {
  NO_RULE,
  useRefundRule,
  watchedTooMuchToday,
  type ReadSettings,
  type RefundRule,
} from './useRefundRule';

afterEach(cleanup);
const text = commerceLaneText.refunds.admin;
const facts = panelsLaneText.courseAdmin.salesDesk.facts;
const RULE = { ...NO_RULE, windowDays: 12, maxWatchedPercent: 35 };
/** Pedida tantos días después del pago, los dos a mediodía */
const askedAfter = (days: number, patch: Parameters<typeof request>[0] = {}) =>
  request({
    paidAt: '2027-01-01T18:00:00Z',
    requestedAt: new Date(Date.UTC(2027, 0, 1 + days, 18)).toISOString(),
    ...patch,
  });

describe('RefundFacts', () => {
  it('dentro de la regla, cada barra va contra el límite puesto', () => {
    render(<RefundFacts row={askedAfter(12, { watchedPercentAtRequest: 34 })} rule={RULE} />);
    const [days, watched] = screen.getAllByRole('progressbar');
    expect(days).toHaveAccessibleName(`${facts.asked(12)}. ${facts.daysLimit(12)}`);
    expect(watched).toHaveAccessibleName(`${text.watched(34)}. ${facts.watchedLimit(35)}`);
  });

  it('pasado el plazo o al llegar al límite de lo visto, lo dice', () => {
    render(<RefundFacts row={askedAfter(13, { watchedPercentAtRequest: 35 })} rule={RULE} />);
    expect(screen.getByText(facts.daysOver(12))).toBeInTheDocument();
    expect(screen.getByText(facts.watchedOver(35))).toBeInTheDocument();
  });

  it('otra regla cambia el resultado de la misma solicitud', () => {
    const row = askedAfter(13, { watchedPercentAtRequest: 35 });
    render(<RefundFacts row={row} rule={{ ...NO_RULE, windowDays: 30, maxWatchedPercent: 50 }} />);
    expect(screen.getByText(facts.daysLimit(30))).toBeInTheDocument();
    expect(screen.getByText(facts.watchedLimit(50))).toBeInTheDocument();
  });

  it('pedida a tiempo y revisada después no sale vencida', () => {
    render(<RefundFacts row={askedAfter(11, { daysSincePaid: 20 })} rule={RULE} />);
    expect(screen.getByText(facts.asked(11))).toBeInTheDocument();
    expect(screen.getByText(facts.daysLimit(12))).toBeInTheDocument();
    expect(screen.queryByText(facts.daysOver(12))).not.toBeInTheDocument();
    expect(screen.getByText(facts.askedOn('12 de enero de 2027'))).toBeInTheDocument();
  });

  it('cuenta días naturales con el reloj de la regla', () => {
    // En México son las 23 del día 1 y las 7 del día 2. En UTC los dos son el día 2
    const row = request({ paidAt: '2027-01-02T05:00:00Z', requestedAt: '2027-01-02T13:00:00Z' });
    const { unmount } = render(<RefundFacts row={row} rule={RULE} />);
    expect(screen.getByText(facts.asked(1))).toBeInTheDocument();
    unmount();
    render(<RefundFacts row={row} rule={{ ...RULE, timeZone: 'UTC' }} />);
    expect(screen.getByText(facts.asked(0))).toBeInTheDocument();
  });

  it('si siguió viendo después de pedirla, dice lo que lleva hoy', () => {
    const row = askedAfter(3, { watchedPercentAtRequest: 4, currentWatchedPercent: 60.4 });
    const { unmount } = render(<RefundFacts row={row} rule={RULE} />);
    expect(screen.getByText(text.watched(4))).toBeInTheDocument();
    expect(screen.getByText(facts.watchedLimit(35))).toBeInTheDocument();
    expect(screen.getByText('Hoy lleva visto 60 %')).toBeInTheDocument();
    unmount();
    // Lo mismo que al pedirla no se repite
    render(<RefundFacts row={{ ...row, currentWatchedPercent: 4 }} rule={RULE} />);
    expect(screen.queryByText(/^Hoy lleva visto/)).not.toBeInTheDocument();
  });

  it('si al pedirla no se sabía cuánto vio y hoy sí, lo dice', () => {
    const row = askedAfter(3, { watchedPercentAtRequest: null, currentWatchedPercent: 20 });
    render(<RefundFacts row={row} rule={RULE} />);
    expect(screen.getByText(text.watchedUnknown)).toBeInTheDocument();
    expect(screen.getByText(facts.watchedToday(20))).toBeInTheDocument();
  });

  it('sin regla enseña los datos sin comparar', () => {
    render(<RefundFacts row={request()} rule={NO_RULE} />);
    expect(screen.getByText(facts.asked(1))).toBeInTheDocument();
    expect(screen.getByText(text.watched(4))).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});

describe('watchedTooMuchToday', () => {
  const late = (currentWatchedPercent: number | null, rule: RefundRule = RULE) =>
    watchedTooMuchToday(
      request({ currentEligible: false, currentReason: 'outside_window', currentWatchedPercent }),
      rule,
    );
  it('con el plazo vencido compara lo visto hoy con la regla', () => {
    expect(late(34.9)).toBe(false);
    expect(late(35)).toBe(true);
    expect(late(null)).toBe(false);
    expect(late(90, { ...RULE, maxWatchedPercent: NO_RULE.maxWatchedPercent })).toBe(false);
  });

  it('si el servidor ya contestó, manda lo que dijo', () => {
    const row = request({ currentEligible: false, currentReason: 'too_much_watched' });
    expect(watchedTooMuchToday(row, NO_RULE)).toBe(true);
    expect(watchedTooMuchToday(request({ currentWatchedPercent: 90 }), RULE)).toBe(false);
  });
});

describe('useRefundRule', () => {
  it('lee la regla de Configuración', async () => {
    const read = vi.fn<ReadSettings>(() =>
      Promise.resolve({
        ok: true,
        value: {
          course_refunds: { windowDays: 12, maxWatchedPercent: 35, timezone: 'America/Tijuana' },
        },
      }),
    );
    const { result } = renderHook(() => useRefundRule(read));
    await waitFor(() => {
      expect(result.current).toEqual({ ...RULE, timeZone: 'America/Tijuana' });
    });
    expect(read).toHaveBeenCalledWith(['course_refunds']);
  });

  it('si no se puede leer no inventa nada', async () => {
    const read = vi.fn<ReadSettings>(() => Promise.reject(new Error('sin red')));
    const { result } = renderHook(() => useRefundRule(read));
    await waitFor(() => {
      expect(read).toHaveBeenCalled();
    });
    expect(result.current).toEqual(NO_RULE);
  });
});
