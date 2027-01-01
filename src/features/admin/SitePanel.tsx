// Sitio y registros, un panel de Administración. Dos tarjetas que se habían quedado en pantallas del ENARM sin ruta y
// que sirven igual en pregrado. Los errores que la app detectó en los navegadores de los alumnos, para saber si algo
// se rompió cuando alguien escribe que no puede entrar o pagar, y cómo nos conocieron los que se registran, en puros
// totales. Las dos solo leen. Lo que es solo del ENARM sigue en sus pantallas, sin tocar
import { ClientErrorsCard } from './ClientErrorsCard';
import { SignupSourcesCard } from './SignupSourcesCard';

export function SitePanel() {
  return (
    <div className="@container">
      <div className="grid items-start gap-x-8 gap-y-5 @4xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <ClientErrorsCard compact />
        {/* En dos columnas la raya de arriba sobra, porque ya no va debajo de la otra */}
        <SignupSourcesCard compact className="@4xl:border-t-0 @4xl:pt-0" />
      </div>
    </div>
  );
}
