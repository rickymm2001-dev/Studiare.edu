// Portada pública de pregrado, lo primero que ve quien no tiene sesión. Es la maqueta que Ricardo aprobó el 1 de enero de
// 2027, hecha con las pantallas reales de Studiare. Orden, barra, inicio, recorrido por dentro, materias, funciones,
// donde quieras, cifras, invita y gana (solo con referralRewards), planes (solo con coursePlans), preguntas, llamada final y
// pie. Cada sección vive en su componente de ./portada y este archivo solo las arma, lee el catálogo y los cursos próximos
// una sola vez y decide las banderas. Las lecturas se bajan con import dinámico para que nada de datos entre al JavaScript
// inicial. Los textos viven en src/i18n/lanes/landing.ts y las cifras del equipo en ./portada/figures.ts
import { useMemo, useRef } from 'react';
import { isFeatureEnabled } from '@/config/featureFlags';
import { useLoaded } from '@/features/store/useLoaded';
import type { LoadUpcoming } from '@/features/waitlist/loaders';
import { useUpcomingCourses } from '@/features/waitlist/useUpcomingCourses';
import { t } from '@/i18n/es-MX';
import { landingLaneText } from '@/i18n/lanes/landing';
import { LandingPlans } from './LandingPlans';
import {
  loadLandingCatalog,
  loadLandingPlans,
  type LoadLandingCatalog,
  type LoadLandingPlans,
} from './landingData';
import { Anywhere } from './portada/Anywhere';
import { Bar } from './portada/Bar';
import { Faq } from './portada/Faq';
import { FinalCall } from './portada/FinalCall';
import { Footer } from './portada/Footer';
import { Hero } from './portada/Hero';
import { useReveal } from './portada/hooks';
import { Invite } from './portada/Invite';
import { NightSky } from './portada/NightSky';
import { barLinks, footerLinks } from './portada/sections';
import { Stats } from './portada/Stats';
import { Subjects } from './portada/Subjects';
import { Tools } from './portada/Tools';
import { Tour } from './portada/Tour';
import './portada/portada.css';
import './portada/portada-inicio.css';
import './portada/portada-funciones.css';
import './portada/portada-cierre.css';

const text = landingLaneText.pregrado;

export interface PregradoLandingProps {
  loadCatalog?: LoadLandingCatalog;
  loadPlans?: LoadLandingPlans;
  /** Se pasa en pruebas. Por omisión lee la bandera coursePlans */
  plansEnabled?: () => boolean;
  /** Se pasa en pruebas. Por omisión lee la bandera referralRewards */
  referralEnabled?: () => boolean;
  /** Se pasa en pruebas. Por omisión lee la bandera blog */
  blogEnabled?: () => boolean;
  /** Se pasa en pruebas. Por omisión lee los cursos próximos del servidor */
  loadUpcoming?: LoadUpcoming;
}

export function PregradoLanding({
  loadCatalog = loadLandingCatalog,
  loadPlans = loadLandingPlans,
  plansEnabled = () => isFeatureEnabled('coursePlans'),
  referralEnabled = () => isFeatureEnabled('referralRewards'),
  blogEnabled = () => isFeatureEnabled('blog'),
  loadUpcoming,
}: PregradoLandingProps) {
  const root = useRef<HTMLDivElement>(null);
  useReveal(root);
  const { state, retry } = useLoaded(loadCatalog);
  const upcoming = useUpcomingCourses(loadUpcoming);
  const catalog = state.status === 'ready' ? state.value : null;
  const plans = plansEnabled();
  const invite = referralEnabled();
  const blog = blogEnabled();
  const links = useMemo(() => barLinks({ plans, invite, blog }), [plans, invite, blog]);
  const footLinks = useMemo(() => footerLinks({ plans, invite, blog }), [plans, invite, blog]);

  return (
    <div ref={root} className="po">
      <title>{t.app.documentTitle(text.documentTitle)}</title>
      <NightSky />
      <Bar links={links} />
      <Hero />
      <Tour />
      <Subjects catalog={state} upcoming={upcoming} retry={retry} />
      <Tools catalog={catalog} upcoming={upcoming} />
      <Anywhere />
      <Stats catalog={catalog} />
      {invite ? <Invite /> : null}
      {plans ? <LandingPlans load={loadPlans} /> : null}
      <Faq />
      <FinalCall />
      <Footer links={footLinks} />
    </div>
  );
}
