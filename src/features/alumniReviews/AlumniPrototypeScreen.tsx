// /resena/prototipo. El camino completo de una reseña en una sola pantalla, para que Ricardo y Paco lo recorran sin cuenta:
// la revisión de Administración y la sección del curso, con los mismos componentes que usa la app. Solo existe en el
// prototipo (sin nube y fuera de producción). Con la base de verdad lleva a la encuesta
import { useCallback, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { alumniReviewsApi, isAlumniDemo } from '@/data/alumniReviews/api';
import { useLoaded } from '@/features/store/useLoaded';
import { alumniLaneText } from '@/i18n/lanes/alumniReviews';
import { alumniPaths } from '@/i18n/lanes/publicPaths';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { SelectField } from '@/ui/components/field';
import { AlumniReviews } from './AlumniReviews';
import { AlumniReviewsAdmin } from './AlumniReviewsAdmin';

const text = alumniLaneText.demo;
const loadOptions = () => alumniReviewsApi.options();

function Tour() {
  const { state } = useLoaded(loadOptions);
  const subjects = state.status === 'ready' ? (state.value?.subjects ?? []) : [];
  const [chosen, setChosen] = useState<string | null>(null);
  // Cambia con cada acción, para que la sección del curso se vuelva a leer
  const [version, setVersion] = useState(0);
  const [round, setRound] = useState(0);
  const subjectId = chosen ?? subjects.find((item) => item.title === 'Bioquímica')?.id ?? '';
  const refresh = useCallback(() => {
    setVersion((value) => value + 1);
  }, []);
  return (
    <div className="mx-auto flex w-full max-w-reading flex-col gap-8 px-5 py-8">
      <ScreenHeader
        title={text.tourTitle}
        description={text.tourLead}
        badges={<Badge variant="simulated">{text.badge}</Badge>}
      />
      <section aria-labelledby="paso-admin" className="flex flex-col gap-3">
        <h2 id="paso-admin" className="m-0 text-xl font-bold text-heading">
          {text.step1}
        </h2>
        <AlumniReviewsAdmin key={round} onChanged={refresh} />
      </section>
      <section aria-labelledby="paso-curso" className="flex flex-col gap-3">
        <h2 id="paso-curso" className="m-0 text-xl font-bold text-heading">
          {text.step2}
        </h2>
        <SelectField
          label={text.course}
          value={subjectId}
          options={subjects.map((subject) => ({ value: subject.id, label: subject.title }))}
          onChange={(event) => {
            setChosen(event.target.value);
          }}
        />
        <AlumniReviews key={`${subjectId}-${String(version)}`} subjectId={subjectId} showEmpty />
      </section>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link to={alumniPaths.survey}>{text.again}</Link>
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            void import('@/data/alumniReviews/demoStore').then(({ resetAlumniDemo }) => {
              resetAlumniDemo();
              setRound((value) => value + 1);
              refresh();
            });
          }}
        >
          {text.reset}
        </Button>
      </div>
    </div>
  );
}

export function AlumniPrototypeScreen({ demo = isAlumniDemo() }: { demo?: boolean }) {
  return demo ? <Tour /> : <Navigate to={alumniPaths.survey} replace />;
}

/** Lo que carga la ruta */
export function AlumniPrototypeRoute() {
  return <AlumniPrototypeScreen />;
}
