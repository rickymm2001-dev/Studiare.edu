// La vista previa de la página pública del instructor, en un cajón junto a su formulario. Lee lo mismo que lee un
// visitante, así que enseña solo lo autorizado y no lo que está esperando revisión. Se pide hasta que se abre
import { ArrowUpRight, Eye } from 'lucide-react';
import { useCallback } from 'react';
import { isFeatureEnabled } from '@/config/featureFlags';
import { EXTRA_KEYS } from '@/data/instructor/extras';
import { InstructorPhoto } from '@/features/instructors/InstructorPhoto';
import type { LoadInstructor } from '@/features/instructors/loaders';
import { instructorPath } from '@/features/instructors/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { instructorsLaneText } from '@/i18n/lanes/instructors';
import { profilePreviewText as copy } from '@/i18n/lanes/panels/instructorPeople';
import { Button } from '@/ui/components/button';
import { SideDrawer } from '@/ui/components/side-drawer';
import { VerifiedBadge } from '@/ui/components/verified-badge';
import { LoadingState } from '@/ui/states/states';

const text = instructorsLaneText.page;

export function ProfilePreviewDrawer({
  open,
  onClose,
  slug,
  load,
}: {
  open: boolean;
  onClose: () => void;
  /** La dirección guardada, no la que está a medio escribir */
  slug: string;
  load: LoadInstructor;
}) {
  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title={copy.title}
      hint={copy.hint}
      icon={Eye}
      closeLabel={copy.close}
      footer={
        // En otra pestaña, para no perder lo que esté escribiendo
        <Button asChild variant="secondary">
          <a href={instructorPath(slug)} target="_blank" rel="noopener noreferrer">
            {copy.openPublic}
            <ArrowUpRight aria-hidden />
            <span className="sr-only">, {copy.newTab}</span>
          </a>
        </Button>
      }
    >
      <PublicPage slug={slug} load={load} />
    </SideDrawer>
  );
}

function PublicPage({ slug, load }: { slug: string; load: LoadInstructor }) {
  const loader = useCallback(() => load(slug), [load, slug]);
  const { state, retry } = useLoaded(loader);
  if (state.status === 'loading') return <LoadingState label={copy.loading} />;
  if (state.status === 'error' || !state.value.ok) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="m-0 rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {copy.failed}
        </p>
        <Button variant="secondary" size="sm" onClick={retry}>
          {copy.retry}
        </Button>
      </div>
    );
  }
  const page = state.value.instructor;
  if (!page) return <p className="m-0 text-sm text-fg-muted">{copy.unpublished}</p>;
  // Lo mismo que pinta la página pública (InstructorProfileScreen.tsx), con sus títulos y en el mismo orden
  const facts = (
    [
      ...EXTRA_KEYS.map((key) => [text.extras[key], page.extras[key] ?? null]),
      [text.discipline, page.discipline],
      [text.license, page.license],
      [text.university, page.university],
    ] as [string, string | null][]
  ).flatMap(([label, value]) => (value === null ? [] : [[label, value] as const]));
  // Con el carrito por curso, un curso es la materia completa. Si no, cada unidad es un curso
  const courses = [
    ...new Set(
      page.courses.map((course) =>
        isFeatureEnabled('courseCart') ? course.subjectTitle : course.blockTitle,
      ),
    ),
  ];
  return (
    <div className="flex flex-col gap-3">
      <InstructorPhoto name={page.displayName} url={page.photoUrl} className="size-24 text-2xl" />
      <div>
        <div className="flex min-w-0 items-center gap-1.5">
          <h3 className="m-0 min-w-0 text-lg font-bold break-words text-fg">{page.displayName}</h3>
          <VerifiedBadge label={instructorsLaneText.verified} />
        </div>
        {/* El icono ya lo dice al lector de pantalla */}
        <p aria-hidden className="m-0 text-sm text-fg-muted">
          {instructorsLaneText.verified}
        </p>
      </div>
      <div>
        <h3 className="m-0 mb-1 text-base font-bold text-fg">{text.aboutTitle}</h3>
        <p className="m-0 text-sm leading-relaxed break-words whitespace-pre-line">
          {page.bio.trim() || text.aboutEmpty}
        </p>
      </div>
      {facts.length === 0 ? null : (
        <div>
          <h3 className="m-0 mb-1 text-base font-bold text-fg">{text.factsTitle}</h3>
          <dl className="m-0 flex flex-col gap-2 text-sm">
            {facts.map(([label, value]) => (
              <div key={label} className="min-w-0 break-words">
                <dt className="text-fg-muted">{label}</dt>
                <dd className="m-0 font-semibold text-fg">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {courses.length === 0 ? null : (
        <div>
          <h3 className="m-0 mb-1 text-base font-bold text-fg">{text.coursesTitle}</h3>
          <ul className="m-0 flex list-none flex-col divide-y divide-line p-0 text-sm">
            {courses.map((title) => (
              <li key={title} className="py-2">
                {title}
              </li>
            ))}
          </ul>
        </div>
      )}
      {page.tagline ? (
        <div className="border-t border-line pt-3 text-sm">
          <h3 className="m-0 mb-1 text-base font-bold text-fg">{copy.taglineTitle}</h3>
          <p className="m-0 break-words">{page.tagline}</p>
          <p className="m-0 text-fg-muted">{copy.taglineWhere}</p>
        </div>
      ) : null}
    </div>
  );
}
