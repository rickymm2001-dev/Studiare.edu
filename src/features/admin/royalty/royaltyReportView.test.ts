import { describe, expect, it } from 'vitest';
import type { RoyaltyReport, RoyaltySteps } from '@/data/admin/royalty/royaltyReport';
import { royaltyTaxesText } from '@/i18n/lanes/royaltyTaxes';
import {
  buildRoyaltyCsv,
  comingMonths,
  MONEY_STEPS,
  readPct,
  recentMonths,
  reportLines,
  sameTaxes,
  taxesAt,
} from './royaltyReportView';

const text = royaltyTaxesText.report;

const steps = (patch: Partial<RoyaltySteps> = {}): RoyaltySteps => ({
  orders: 1,
  grossMxn: 1000,
  ivaMxn: 137.93,
  netOfIvaMxn: 862.07,
  refundedMxn: 0,
  commissionMxn: 0,
  royaltyBaseMxn: 862.07,
  royaltyMxn: 86.21,
  balanceMxn: 775.86,
  unassignedMxn: 0,
  isrWithholdingMxn: 0,
  ivaWithholdingMxn: 0,
  ...patch,
});
const report: RoyaltyReport = {
  month: '2027-03-01',
  taxes: {
    ivaPct: 16,
    isrWithholdingPct: 0,
    ivaWithholdingPct: 0,
    since: null,
    configured: true,
  },
  history: [],
  rows: [
    { ...steps(), instructorId: 'i1', name: '=Instructor', courses: ['Curso A', 'Curso B'] },
    {
      ...steps({ royaltyMxn: 0, balanceMxn: 0, unassignedMxn: 862.07 }),
      instructorId: null,
      name: null,
      courses: ['Curso C'],
    },
  ],
  instructors: steps(),
  total: steps({
    orders: 2,
    grossMxn: 2000,
    ivaMxn: 275.86,
    netOfIvaMxn: 1724.14,
    royaltyBaseMxn: 1724.14,
    unassignedMxn: 862.07,
  }),
  unassigned: [],
};

describe('buildRoyaltyCsv', () => {
  const lines = buildRoyaltyCsv(report).split('\r\n');

  it('lleva encabezado, los instructores con su total, lo que no tiene instructor, todo lo cobrado y las tasas', () => {
    expect(lines).toHaveLength(6);
    expect(lines[5]).toBe('');
    expect(lines[0]?.split('","')).toHaveLength(MONEY_STEPS.length + 7);
    expect(lines[4]).toBe(
      `"2027-03","${text.total}","","2","2000","275.86","1724.14","0","0","1724.14","86.21","775.86","862.07","0","0","16","0","0"`,
    );
  });

  it('el total de instructores no suma lo que no tiene instructor', () => {
    expect(lines[2]).toBe(
      `"2027-03","${text.instructorsTotal}","","1","1000","137.93","862.07","0","0","862.07","86.21","775.86","0","0","0","16","0","0"`,
    );
    expect(lines[3]).toBe(
      `"2027-03","${text.unassigned}","Curso C","1","1000","137.93","862.07","0","0","862.07","0","0","862.07","0","0","16","0","0"`,
    );
  });

  it('sin cursos huérfanos en el mes basta el total de instructores', () => {
    const only = { ...report, rows: report.rows.slice(0, 1), total: report.instructors };
    expect(reportLines(only).map((line) => line.id)).toEqual(['i1', 'instructors']);
  });

  it('un nombre que parece fórmula no se corre', () => {
    expect(lines[1]).toBe(
      `"2027-03","'=Instructor","Curso A; Curso B","1","1000","137.93","862.07","0","0","862.07","86.21","775.86","0","0","0","16","0","0"`,
    );
  });
});

describe('los meses y las tasas', () => {
  it('van del mes actual hacia atrás y cruzan el año, en la hora de Mérida', () => {
    // En Mérida todavía es 31 de enero
    expect(recentMonths(3, new Date('2027-02-01T03:00:00Z'))).toEqual([
      '2027-01-01',
      '2026-12-01',
      '2026-11-01',
    ]);
  });

  it('los que siguen también cruzan el año', () => {
    expect(comingMonths(3, new Date('2026-12-21T12:00:00Z'))).toEqual([
      '2026-12-01',
      '2027-01-01',
      '2027-02-01',
    ]);
  });

  it('cada mes usa la tasa que ya valía, y con la misma fecha la última guardada', () => {
    const change = (ivaPct: number, since: string | null) => ({
      ivaPct,
      isrWithholdingPct: 0,
      ivaWithholdingPct: 0,
      since,
      changedAt: '2027-03-02T12:00:00Z',
      changedBy: null,
    });
    const history = [
      change(10, '2027-05-01'),
      change(0, '2027-03-01'),
      change(8, '2027-03-01'),
      change(16, null),
    ];
    expect(taxesAt(history, '2027-02-01')?.ivaPct).toBe(16);
    expect(taxesAt(history, '2027-03-01')?.ivaPct).toBe(0);
    expect(taxesAt(history, '2027-04-01')?.ivaPct).toBe(0);
    expect(taxesAt(history, '2027-05-01')?.ivaPct).toBe(10);
    expect(taxesAt([], '2027-05-01')).toBeNull();
  });

  it.each([
    ['16', 16],
    [' 10,6667 ', 10.6667],
    ['0', 0],
    ['50', 50],
    ['50.1', null],
    ['-1', null],
    ['1.23456', null],
    ['', null],
    ['16 %', null],
  ])('lee %s', (raw, value) => {
    expect(readPct(raw)).toBe(value);
  });

  it('compara las tres tasas', () => {
    const taxes = { ivaPct: 16, isrWithholdingPct: 0, ivaWithholdingPct: 0 };
    expect(sameTaxes(taxes, { ...taxes })).toBe(true);
    expect(sameTaxes(taxes, { ...taxes, ivaWithholdingPct: 1 })).toBe(false);
  });
});
