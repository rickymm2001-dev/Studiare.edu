import { describe, expect, it } from 'vitest';
import type { AccessEntry } from '@/data/catalog/myCourses';
import { coversFromAccess } from './model';

const row = (over: Partial<AccessEntry>): AccessEntry => ({
  scope: 'block',
  subjectId: null,
  blockId: 'B1',
  lessonId: null,
  title: null,
  subjectTitle: null,
  startsAt: '2026-12-01T00:00:00Z',
  endsAt: '2027-06-01T00:00:00Z',
  source: 'purchase',
  ...over,
});

describe('coberturas desde los accesos', () => {
  it('solo las vigentes', () => {
    const now = new Date('2026-12-16T00:00:00Z');
    expect(
      coversFromAccess(
        [
          row({}),
          row({ scope: 'lesson', blockId: null, lessonId: 'L9' }),
          row({ endsAt: '2026-12-10T00:00:00Z', blockId: 'VENCIDO' }),
          row({ scope: 'subject', blockId: null, subjectId: 'S1' }),
        ],
        now,
      ),
    ).toEqual([
      { scope: 'block', blockId: 'B1' },
      { scope: 'lesson', lessonId: 'L9' },
      { scope: 'subject', subjectId: 'S1' },
    ]);
  });
});
