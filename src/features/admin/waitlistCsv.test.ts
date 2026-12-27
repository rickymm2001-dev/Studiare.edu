import { describe, expect, it } from 'vitest';
import type { WaitlistEntry } from '@/data/waitlist/waitlistAdmin';
import { buildWaitlistCsv } from './waitlistCsv';

const entry = (patch: Partial<WaitlistEntry> = {}): WaitlistEntry => ({
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'investigacion',
  name: 'Ana Pérez',
  email: 'ana@ejemplo.mx',
  interest: 'thesis',
  interestOther: null,
  stage: 'clinical',
  semester: null,
  university: null,
  specialty: null,
  specialtyOther: null,
  referralCode: null,
  discountPct: 20,
  discountDays: 14,
  createdAt: '2027-01-10T12:00:00.000Z',
  ...patch,
});

describe('buildWaitlistCsv', () => {
  it('lleva encabezado y un renglón por registro, con CRLF al final', () => {
    const csv = buildWaitlistCsv([entry()]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe(
      '"Fecha","Curso","Nombre","Correo","Interés","Otro interés","Etapa","Semestre","Universidad","Especialidad de interés","Otra especialidad","Invitación","Descuento (%)","Vigencia (días)","Viene de"',
    );
    expect(lines[1]).toBe(
      '"2027-01-10","investigacion","Ana Pérez","ana@ejemplo.mx","Para mi tesis","","Ciclos clínicos","","","","","","20","14",""',
    );
    const full = buildWaitlistCsv([
      entry({ semester: 3, university: 'UADY', specialty: 'other', specialtyOther: 'Genética' }),
    ]).split('\r\n')[1];
    expect(full).toContain('"3","UADY","Otra","Genética"');
    const noe = buildWaitlistCsv([
      entry({ interest: 'other', interestOther: 'Encuesta de Noé' }),
    ]).split('\r\n')[1];
    expect(noe?.endsWith('"20","14","Encuesta de Noé"')).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('neutraliza con apóstrofo lo que empieza con = + - @ para que Excel no lo corra como fórmula', () => {
    const csv = buildWaitlistCsv([
      entry({
        name: '=HYPERLINK("http://x","y")',
        interest: 'other',
        interestOther: '+cmd',
        referralCode: '@x',
      }),
      entry({ name: '-2+3' }),
    ]);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(csv).toContain(`"'+cmd"`);
    expect(csv).toContain(`"'@x"`);
    expect(csv).toContain(`"'-2+3"`);
    expect(csv).not.toMatch(/,"[=+\-@]/);
  });

  it('las comillas y las comas de un nombre no rompen las celdas', () => {
    const csv = buildWaitlistCsv([entry({ name: 'Ana "la Dra." Pérez, Jr.' })]);
    expect(csv).toContain('"Ana ""la Dra."" Pérez, Jr."');
  });
});
