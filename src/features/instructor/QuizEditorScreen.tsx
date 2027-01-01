// Un cuestionario, en su propia dirección. Por ahora lleva a la página del curso, donde hoy se edita
import { Navigate, useLocation, useParams } from 'react-router';
import { text } from './instructorState';

export function QuizEditorScreen() {
  const { subjectId = '' } = useParams();
  const { state } = useLocation() as { state: unknown };
  return <Navigate to={text.subjectPath(subjectId)} state={state} replace />;
}
