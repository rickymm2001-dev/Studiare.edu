// Página de clase (C2). Con acceso, o si es clase de muestra, monta el reproductor (LessonPlayer se encarga de
// la carga, el dispositivo y la marca de agua), los materiales, el vencimiento y la clase anterior y siguiente.
// Sin acceso nunca monta el reproductor y ofrece comprar la clase, su bloque o su materia. Los datos salen de
// Mis cursos si el alumno ya la tiene, y si no de la vitrina
import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { longDate } from '@/features/billing/planState';
import { PurchasePanel } from '@/features/purchase/PurchasePanel';
import { LessonPlayer } from '@/features/video/LessonPlayer';
import { accessLaneText } from '@/i18n/lanes/access';
import { contentLaneText } from '@/i18n/lanes/content';
import { t } from '@/i18n/es-MX';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { EmptyState, LoadingState } from '@/ui/states/states';
import { LessonMaterials, type LessonMaterialsProps } from './LessonMaterials';
import type { LoadLessonQuizzes } from '@/features/quiz/loaders';
import { LessonQuizSlot } from './LessonQuizSlot';
import { resolveLesson, type LessonPage } from './lessonView';
import {
  defaultLoadAccess,
  defaultLoadCatalog,
  defaultLoadCourseLessons,
  type LoadAccess,
  type LoadCatalog,
  type LoadCourseLessons,
} from './loaders';
import { BackToStore, LoadFailed } from './parts';
import { blockPath, lessonPath, subjectPath } from './paths';
import { useLoaded } from './useLoaded';

const store = contentLaneText.store;
const text = contentLaneText.lesson;

export interface LessonScreenProps extends Pick<
  LessonMaterialsProps,
  'loadMaterials' | 'downloadFile' | 'save'
> {
  lessonId?: string;
  loadCatalog?: LoadCatalog;
  loadAccess?: LoadAccess;
  loadCourseLessons?: LoadCourseLessons;
  loadQuizzes?: LoadLessonQuizzes;
  now?: () => Date;
}

export function LessonScreen({
  lessonId,
  loadCatalog = defaultLoadCatalog,
  loadAccess = defaultLoadAccess,
  loadCourseLessons = defaultLoadCourseLessons,
  now = () => new Date(),
  loadQuizzes,
  ...materials
}: LessonScreenProps) {
  const params = useParams();
  const id = lessonId ?? params.lessonId ?? '';
  const load = useCallback(async () => {
    const [courses, catalog, access] = await Promise.all([
      loadCourseLessons().catch(() => ({ ok: false as const, reason: 'failed' as const })),
      loadCatalog().catch(() => ({ ok: false as const, reason: 'failed' as const })),
      loadAccess().catch(() => ({ ok: false as const, reason: 'failed' as const })),
    ]);
    return resolveLesson(id, { courses, catalog, access }, now());
    // now cambia en cada render por omisión y no debe repetir la carga
    // eslint-disable-next-line react-hooks/exhaustive-deps -- now no entra a las dependencias a propósito
  }, [id, loadCatalog, loadAccess, loadCourseLessons]);
  const { state, retry } = useLoaded(load);

  if (state.status === 'loading') {
    return (
      <>
        <ScreenHeader title={store.title} />
        <LoadingState label={text.loading} />
      </>
    );
  }
  if (state.status === 'error' || state.value.kind === 'error') {
    return (
      <>
        <ScreenHeader title={store.title} />
        <LoadFailed title={text.errorTitle} body={text.errorBody} onRetry={retry} />
      </>
    );
  }
  if (state.value.kind === 'not_found') {
    return (
      <>
        <ScreenHeader title={text.notFoundTitle} />
        <EmptyState
          title={text.notFoundTitle}
          description={text.notFoundBody}
          action={<BackToStore />}
        />
      </>
    );
  }
  return (
    <LessonPageView
      key={id}
      page={state.value.page}
      materials={materials}
      {...(loadQuizzes ? { loadQuizzes } : {})}
    />
  );
}

function LessonPageView({
  page,
  materials,
  loadQuizzes,
}: {
  page: LessonPage;
  materials: Pick<LessonMaterialsProps, 'loadMaterials' | 'downloadFile' | 'save'>;
  loadQuizzes?: LoadLessonQuizzes;
}) {
  const [part, setPart] = useState(1);
  return (
    <>
      <nav aria-label={text.breadcrumbLabel} className="text-sm text-fg-muted">
        <ol className="m-0 flex list-none flex-wrap items-center gap-x-2 p-0">
          <li>
            <Link
              to={subjectPath(page.subjectSlug)}
              className="inline-flex min-h-11 items-center underline underline-offset-4"
            >
              {page.subjectTitle}
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link
              to={blockPath(page.subjectSlug, page.blockSlug)}
              className="inline-flex min-h-11 items-center underline underline-offset-4"
            >
              {page.blockTitle}
            </Link>
          </li>
        </ol>
      </nav>
      <ScreenHeader
        title={page.title}
        {...(page.description ? { description: page.description } : {})}
        badges={page.isFreeSample ? <Badge variant="info">{store.sample}</Badge> : null}
      />
      {page.durationSeconds !== null ? (
        <p className="text-sm text-fg-muted">{store.duration(page.durationSeconds)}</p>
      ) : null}
      {page.canWatch ? (
        <>
          <section aria-label={text.regionPlayer} className="flex flex-col gap-3">
            {!page.hasAccess ? <p className="text-sm text-fg-muted">{text.sampleNotice}</p> : null}
            <LessonPlayer lessonId={page.id} part={part} onPartChange={setPart} />
          </section>
          {page.endsAt ? (
            <p className="text-sm text-fg-muted">{text.accessUntil(longDate(page.endsAt))}</p>
          ) : null}
          <LessonQuizSlot lessonId={page.id} {...(loadQuizzes ? { loadQuizzes } : {})} />
          {page.hasAccess ? <LessonMaterials lessonId={page.id} {...materials} /> : null}
        </>
      ) : (
        <NoAccess page={page} />
      )}
      <LessonNav page={page} />
    </>
  );
}

function NoAccess({ page }: { page: LessonPage }) {
  const mine = contentLaneText.myCourses;
  if (page.deviceBlocked) {
    return (
      <section aria-labelledby="clase-dispositivo" className="flex flex-col gap-2">
        <h2 id="clase-dispositivo" className="text-lg font-bold text-fg">
          {mine.deviceTitle}
        </h2>
        <p className="text-fg-muted">{mine.deviceBody}</p>
        <Button asChild className="self-start">
          <Link to={accessLaneText.paths.devices}>{mine.devicesLink}</Link>
        </Button>
      </section>
    );
  }
  return (
    <section aria-labelledby="clase-sin-acceso" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="clase-sin-acceso" className="text-lg font-bold text-fg">
          {text.noAccessTitle}
        </h2>
        <p className="text-fg-muted">{text.noAccessBody}</p>
      </div>
      {page.lessonOffer ? (
        <PurchasePanel
          productId={page.lessonOffer.productId}
          title={page.title}
          priceMxn={page.lessonOffer.priceMxn}
        />
      ) : (
        <p className="text-sm text-fg-muted">{text.notForSale}</p>
      )}
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {page.blockOffer ? (
          <li>
            <Link
              to={blockPath(page.subjectSlug, page.blockSlug)}
              className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              {text.buyBlock(page.blockTitle)}
            </Link>
            <span className="text-fg-muted"> {t.billing.price(page.blockOffer.priceMxn)}</span>
          </li>
        ) : null}
        {page.subjectOffer ? (
          <li>
            <Link
              to={subjectPath(page.subjectSlug)}
              className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              {text.buySubject(page.subjectTitle)}
            </Link>
            <span className="text-fg-muted"> {t.billing.price(page.subjectOffer.priceMxn)}</span>
          </li>
        ) : null}
      </ul>
      <Button asChild variant="secondary" className="self-start">
        <Link to={subjectPath(page.subjectSlug)}>
          {contentLaneText.block.backToSubject(page.subjectTitle)}
        </Link>
      </Button>
    </section>
  );
}

function LessonNav({ page }: { page: LessonPage }) {
  return (
    <nav aria-label={text.navLabel} className="flex flex-wrap items-stretch justify-between gap-3">
      {page.previous ? (
        <Button asChild variant="secondary">
          <Link to={lessonPath(page.previous.id)} rel="prev">
            <span aria-hidden>←</span>
            <span className="flex flex-col items-start text-left">
              <span className="text-xs text-fg-muted">{text.previous}</span>
              <span>{page.previous.title}</span>
            </span>
          </Link>
        </Button>
      ) : (
        <span />
      )}
      {page.next ? (
        <Button asChild variant="secondary">
          <Link to={lessonPath(page.next.id)} rel="next">
            <span className="flex flex-col items-end text-right">
              <span className="text-xs text-fg-muted">{text.next}</span>
              <span>{page.next.title}</span>
            </span>
            <span aria-hidden>→</span>
          </Link>
        </Button>
      ) : (
        <Button asChild variant="secondary">
          <Link to={blockPath(page.subjectSlug, page.blockSlug)}>{text.backToBlock}</Link>
        </Button>
      )}
    </nav>
  );
}
