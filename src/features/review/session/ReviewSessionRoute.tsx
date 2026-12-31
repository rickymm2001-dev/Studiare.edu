// La entrada de /repasar/sesion, dentro del marco de enfoque. Mientras no exista la sesión en su propia pantalla lleva a
// Repasar, que hoy elige qué repasar y lleva la sesión en el mismo lugar
import { Navigate } from 'react-router';
import { screenPath } from '@/app/screens';

export function ReviewSessionRoute() {
  return <Navigate to={screenPath('review')} replace />;
}
