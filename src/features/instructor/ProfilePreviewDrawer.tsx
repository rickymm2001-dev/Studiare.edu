// La vista previa de la página pública del instructor, en un cajón junto a su formulario. Lee lo mismo que lee un
// visitante, así que enseña solo lo autorizado y no lo que está esperando revisión. Se pide hasta que se abre
import { ArrowUpRight, Eye } from 'lucide-react';
import { useCallback } from 'react';
import type { LoadInstructor } from '@/features/instructors/loaders';
import { instructorPath } from '@/features/instructors/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { profilePreviewText as copy } from '@/i18n/lanes/panels/instructorPeople';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { SideDrawer } from '@/ui/components/side-drawer';
import { LoadingState } from '@/ui/states/states';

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
  const courses = [...new Set(page.courses.map((course) => course.subjectTitle))];
  return (
    <div className="flex flex-col gap-3">
      <Avatar name={page.displayName} src={page.photoUrl} className="size-24 text-2xl" />
      <div>
        <h3 className="m-0 text-lg font-bold break-words text-fg">{page.displayName}</h3>
        <p className="m-0 text-sm break-words text-fg-muted">{page.tagline}</p>
      </div>
      <p className="m-0 text-sm leading-relaxed break-words whitespace-pre-line">{page.bio}</p>
      {courses.length === 0 ? null : (
        <div>
          <h3 className="m-0 mb-1 text-base font-bold text-fg">{copy.courses}</h3>
          <ul className="m-0 flex list-none flex-col divide-y divide-line p-0 text-sm">
            {courses.map((title) => (
              <li key={title} className="py-2">
                {title}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
