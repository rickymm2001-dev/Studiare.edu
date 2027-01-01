// @vitest-environment jsdom
// Los datos de una solicitud contra la regla de Configuración. Las reglas de aquí son distintas de las que trae la base al
// empezar, para que una cifra escrita en el código se note
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { commerceLaneText } from '@/i18n/lanes/commerce';
import { panelsLaneText } from '@/i18n/lanes/panels';
import { RefundFacts } from './RefundFacts';
import { request } from './refundFakes';
import { NO_RULE, useRefundRule, type ReadSettings } from './useRefundRule';

afterEach(cleanup);
const text = commerceLaneText.refunds.admin;
const facts = panelsLaneText.courseAdmin.salesDesk.facts;
const RULE = { windowDays: 12, maxWatchedPercent: 35 };

describe('RefundFacts', () => {
  it('dentro de la regla, cada barra va contra el límite puesto', () => {
    render(
      <RefundFacts row={request({ daysSincePaid: 12, watchedPercentAtRequest: 34 })} rule={RULE} />,
    );
    const [days, watched] = screen.getAllByRole('progressbar');
    expect(days).toHaveAccessibleName(`${text.days(12)}. ${facts.daysLimit(12)}`);
    expect(watched).toHaveAccessibleName(`${text.watched(34)}. ${facts.watchedLimit(35)}`);
  });

  it('pasado el plazo o al llegar al límite de lo visto, lo dice', () => {
    render(
      <RefundFacts row={request({ daysSincePaid: 13, watchedPercentAtRequest: 35 })} rule={RULE} />,
    );
    expect(screen.getByText(facts.daysOver(12))).toBeInTheDocument();
    expect(screen.getByText(facts.watchedOver(35))).toBeInTheDocument();
  });

  it('otra regla cambia el resultado de la misma solicitud', () => {
    const row = request({ daysSincePaid: 13, watchedPercentAtRequest: 35 });
    render(<RefundFacts row={row} rule={{ windowDays: 30, maxWatchedPercent: 50 }} />);
    expect(screen.getByText(facts.daysLimit(30))).toBeInTheDocument();
    expect(screen.getByText(facts.watchedLimit(50))).toBeInTheDocument();
  });

  it('sin regla enseña los datos sin comparar', () => {
    render(<RefundFacts row={request()} rule={NO_RULE} />);
    expect(screen.getByText(text.days(1))).toBeInTheDocument();
    expect(screen.getByText(text.watched(4))).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});

describe('useRefundRule', () => {
  it('lee la regla de Configuración', async () => {
    const read = vi.fn<ReadSettings>(() =>
      Promise.resolve({
        ok: true,
        value: { course_refunds: { windowDays: 12, maxWatchedPercent: 35 } },
      }),
    );
    const { result } = renderHook(() => useRefundRule(read));
    await waitFor(() => {
      expect(result.current).toEqual(RULE);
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
