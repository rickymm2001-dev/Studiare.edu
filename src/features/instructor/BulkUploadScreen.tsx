// Subir varias clases a una unidad, en su propia dirección. Por ahora lleva a la página del curso, donde hoy se suben
import { Navigate, useLocation, useParams } from 'react-router';
import { text } from './instructorState';

export function BulkUploadScreen() {
  const { subjectId = '' } = useParams();
  const { state } = useLocation() as { state: unknown };
  return <Navigate to={text.subjectPath(subjectId)} state={state} replace />;
}
