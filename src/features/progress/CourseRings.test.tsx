// @vitest-environment jsdom
// Los anillos por curso de Cómo vas, con su carga, su vacío y su error
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MyCourseLessonsResult } from '@/data/catalog/myCourses';
import { myCourses } from '@/features/store/testFixtures';
import { courseProgress } from '@/features/store/myCoursesView';
import { progressStudentText } from '@/i18n/lanes/progressStudent';
import { CourseRings } from './CourseRings';

const text = progressStudentText.courses;
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const show = (load: () => Promise<MyCourseLessonsResult>) =>
  render(
    <MemoryRouter>
      <CourseRings load={load} />
    </MemoryRouter>,
  );

describe('CourseRings', () => {
  it('pone un anillo por curso, con el mismo avance de Mis cursos y su enlace', async () => {
    const courses = myCourses();
    const [subject] = courses.subjects;
    if (!subject) throw new Error('fixture');
    show(() => Promise.resolve({ ok: true, courses }));
    const label = text.ring(subject.title, courseProgress(subject));
    expect(await screen.findByRole('img', { name: label })).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(courses.subjects.length);
    expect(screen.getByRole('link', { name: subject.title })).toHaveAttribute(
      'href',
      '/mis-cursos',
    );
    expect(screen.getByRole('link', { name: text.seeAll })).toHaveAttribute('href', '/mis-cursos');
  });

  it('sin cursos o sin sesión de la nube invita al catálogo y no avisa fallas', async () => {
    show(() => Promise.resolve({ ok: true, courses: { subjects: [] } }));
    expect(await screen.findByText(text.empty)).toBeVisible();
    cleanup();
    show(() => Promise.resolve({ ok: false, reason: 'unauthorized' }));
    expect(await screen.findByRole('link', { name: text.emptyCta })).toHaveAttribute(
      'href',
      '/cursos',
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('con la cuenta en otro dispositivo manda a Dispositivos, sin alerta ni reintento', async () => {
    show(() => Promise.resolve({ ok: false, reason: 'device' }));
    expect(await screen.findByText(text.device)).toBeVisible();
    expect(screen.getByRole('link', { name: text.deviceCta })).toHaveAttribute(
      'href',
      '/acceso/dispositivos',
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('un fallo avisa y se reintenta', async () => {
    const load = vi
      .fn<() => Promise<MyCourseLessonsResult>>()
      .mockResolvedValueOnce({ ok: false, reason: 'failed' })
      .mockResolvedValue({ ok: true, courses: myCourses() });
    show(load);
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failed);
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findAllByRole('img')).toHaveLength(myCourses().subjects.length);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
