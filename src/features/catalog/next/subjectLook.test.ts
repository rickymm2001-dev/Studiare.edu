// El icono de cada materia, el mismo en la tienda, en el panel del instructor y en Administración
import { BookOpen, Brain, HeartPulse } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { subjectLook } from './subjectLook';

describe('subjectLook', () => {
  it('cada materia tiene su icono, y una nueva toma el libro', () => {
    expect(subjectLook('anatomia-i').icon).toBe(HeartPulse);
    expect(subjectLook('anatomia-ii').icon).toBe(Brain);
    expect(subjectLook('otra-cosa').icon).toBe(BookOpen);
  });
});
