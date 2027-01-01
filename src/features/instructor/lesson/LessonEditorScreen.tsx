// Una clase, en su propia dirección. Por ahora lleva a la página del curso con la clase abierta, donde hoy se edita
import { Navigate, useLocation, useParams } from 'react-router';
import { text } from '../instructorState';

export function LessonEditorScreen() {
  const { subjectId = '', lessonId = '' } = useParams();
  const { state } = useLocation() as { state: unknown };
  return <Navigate to={text.lessonPath(subjectId, lessonId)} state={state} replace />;
}
