// La entrada de /repasar/tarjeta, dentro del marco de enfoque. Mientras no exista el editor en su propia pantalla lleva a
// Mazos, que es donde hoy se crean y se editan las tarjetas
import { Navigate } from 'react-router';
import { screenPath } from '@/app/screens';

export function CardEditorRoute() {
  return <Navigate to={screenPath('decks')} replace />;
}
