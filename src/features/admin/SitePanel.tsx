// Sitio y registros, un panel de Administración. Dos tarjetas que se habían quedado en pantallas del ENARM sin ruta y
// que sirven igual en pregrado. Los errores que la app detectó en los navegadores de los alumnos, para saber si algo
// se rompió cuando alguien escribe que no puede entrar o pagar, y cómo nos conocieron los que se registran, en puros
// totales. Las dos solo leen. Lo que es solo del ENARM sigue en sus pantallas, sin tocar
import { ClientErrorsCard } from './ClientErrorsCard';
import { SignupSourcesCard } from './SignupSourcesCard';

export function SitePanel() {
  return (
    <div className="flex flex-col gap-4">
      <ClientErrorsCard />
      <SignupSourcesCard />
    </div>
  );
}
