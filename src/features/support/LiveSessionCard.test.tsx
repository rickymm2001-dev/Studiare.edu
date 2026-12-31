// @vitest-environment jsdom
// La tarjeta clara de la sesión semanal en vivo
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { MySubjectSupport } from '@/data/catalog/courseSupport';
import { supportLaneText } from '@/i18n/lanes/support';
import { LiveSessionCard } from './LiveSessionCard';

const text = supportLaneText.mine.live;
afterEach(cleanup);

// Un miércoles, y la sesión es los jueves
const NOW = new Date('2027-01-06T18:00:00Z');
const support = (patch: Partial<MySubjectSupport> = {}): MySubjectSupport => ({
  subjectId: '00000000-0000-4000-8000-000000000001',
  subjectSlug: 'bioquimica',
  subjectTitle: 'Bioquímica',
  instructorName: 'Ana Prueba',
  instructorCredential: null,
  coveragePct: 100,
  liveThresholdPct: 50,
  tier: 'group',
  whatsapp: '+525500000000',
  replyHoursMin: 1,
  replyHoursMax: 24,
  serviceHours: null,
  liveUrl: 'https://meet.google.com/aaa-bbbb-ccc',
  liveSlot: { weekday: 4, time: '20:00', minutes: 60 },
  hasLive: true,
  groupMax: 6,
  group: null,
  ...patch,
});

describe('LiveSessionCard', () => {
  it('dice el horario, la próxima fecha, el curso y quién la da, en pastel plano', () => {
    render(<LiveSessionCard support={support()} now={NOW} />);
    const card = screen.getByRole('region', { name: text.title });
    expect(card).toHaveClass('bg-primary-soft');
    expect(card.className).not.toMatch(/gradient|bg-primary(?!-soft)/);
    expect(screen.getByText(supportLaneText.slot(4, '20:00'))).toBeVisible();
    expect(screen.getByText(text.next('7 de enero'))).toBeVisible();
    expect(screen.getByText('Bioquímica · Ana Prueba')).toBeVisible();
    expect(screen.getByRole('link', { name: text.joinLabel('Bioquímica') })).toHaveAttribute(
      'href',
      'https://meet.google.com/aaa-bbbb-ccc',
    );
    const calendar = screen.getByRole('link', { name: text.calendarLabel('Bioquímica') });
    expect(calendar.getAttribute('href')).toContain('20270107T200000');
  });

  it('manda la hora y el enlace del grupo de estudio', () => {
    render(
      <LiveSessionCard
        now={NOW}
        as="h3"
        support={support({
          group: {
            id: 'g',
            name: 'Los de la 3B',
            code: 'ABCDEFGH',
            members: [],
            isMine: true,
            liveUrl: 'https://meet.google.com/ddd-eeee-fff',
            liveSlot: { weekday: 5, time: '18:00', minutes: 60 },
          },
        })}
      />,
    );
    expect(screen.getByRole('heading', { level: 3, name: text.title })).toBeVisible();
    expect(screen.getByText(supportLaneText.slot(5, '18:00'))).toBeVisible();
    expect(screen.getByRole('link', { name: text.joinLabel('Bioquímica') })).toHaveAttribute(
      'href',
      'https://meet.google.com/ddd-eeee-fff',
    );
  });

  it('sin enlace todavía lo dice, y sin sesión o sin el porcentaje no pinta nada', () => {
    const { rerender, container } = render(
      <LiveSessionCard support={support({ liveUrl: null, liveSlot: null })} now={NOW} />,
    );
    expect(screen.getByText(text.pending)).toBeVisible();
    expect(screen.queryByRole('link')).toBeNull();
    rerender(<LiveSessionCard support={support({ liveUrl: null, hasLive: false })} now={NOW} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<LiveSessionCard support={support({ tier: 'whatsapp', liveUrl: null })} now={NOW} />);
    expect(container).toBeEmptyDOMElement();
  });
});
