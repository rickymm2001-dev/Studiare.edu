// Portada pública de pregrado, replanteo del 10 de diciembre de 2026 (docs/REPLANTEO_ESTRUCTURA.md), dirección
// Lámina. Lo primero que ve quien no tiene sesión. Vende el estudio completo y sus herramientas (repaso espaciado,
// notas que se vuelven tarjetas y, solo con la bandera partialExam, el simulador de parcial) y muestra el catálogo con
// precios, que salen de la base y nunca de aquí. La franja de materias sale del mismo catálogo, que se lee una vez. El encabezado, el héroe, la franja de materias, el catálogo y las herramientas siguen el rediseño
// de Ricardo del 13 de diciembre de 2026. Orden: barra clara, héroe, materias, catálogo, herramientas, la pantalla de
// la clase, cómo funciona la clase, planes (solo con la bandera coursePlans), invita y gana (solo con referralRewards), preguntas, cierre y pie. La sección
// ¿Quiénes somos? salió de la portada el 14 de diciembre de 2026, Ricardo la tachó en su lámina 14. Sus componentes
// siguen en el repo y el perfil público del instructor no cambia. Un solo movimiento no pedido, la composición del héroe al cargar. Las lecturas se bajan
// con import dinámico para que nada de datos entre al JavaScript inicial. El texto vive en src/i18n/lanes/landing.ts
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import logoDarkUrl from '@/assets/brand/studiare-logo-dark.png';
import { BRAND } from '@/config/brand';
import { isFeatureEnabled } from '@/config/featureFlags';
import { catalogPath } from '@/features/store/paths';
import { useLoaded } from '@/features/store/useLoaded';
import { useUpcomingCourses } from '@/features/waitlist/useUpcomingCourses';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { blogPaths } from '@/i18n/lanes/publicPaths';
import { shellNavText } from '@/i18n/lanes/shellNav';
import { legalText } from '@/i18n/legal';
import { t } from '@/i18n/es-MX';
import { ClassComposition } from './ClassComposition';
import { LandingCatalog } from './LandingCatalog';
import { LandingNav, type LandingNavItem } from './LandingNav';
import { LandingPlans } from './LandingPlans';
import { ReferralSection } from './ReferralSection';
import { ScreensSection } from './ScreensSection';
import { SubjectsBand } from './SubjectsBand';
import { ToolsSection } from './ToolsSection';
import {
  loadLandingCatalog,
  loadLandingPlans,
  type LoadLandingCatalog,
  type LoadLandingPlans,
} from './landingData';
import { useActiveSection } from './useReveal';
import type { LoadUpcoming } from '@/features/waitlist/loaders';
import './landing.css';
import './lamina.css';

const text = landingLaneText.pregrado;
const paths = accessLaneText.paths;

export interface PregradoLandingProps {
  loadCatalog?: LoadLandingCatalog;
  loadPlans?: LoadLandingPlans;
  /** Se pasa en pruebas. Por omisión lee la bandera coursePlans */
  plansEnabled?: () => boolean;
  /** Se pasa en pruebas. Por omisión lee la bandera referralRewards */
  referralEnabled?: () => boolean;
  /** Se pasa en pruebas. Por omisión lee la bandera blog */
  blogEnabled?: () => boolean;
  /** Se pasa en pruebas. Por omisión lee la bandera partialExam, la del simulador de parcial */
  examEnabled?: () => boolean;
  /** Se pasa en pruebas. Por omisión lee los cursos próximos del servidor */
  loadUpcoming?: LoadUpcoming;
}

export function PregradoLanding({
  loadCatalog = loadLandingCatalog,
  loadPlans = loadLandingPlans,
  plansEnabled = () => isFeatureEnabled('coursePlans'),
  referralEnabled = () => isFeatureEnabled('referralRewards'),
  blogEnabled = () => isFeatureEnabled('blog'),
  examEnabled = () => isFeatureEnabled('partialExam'),
  loadUpcoming,
}: PregradoLandingProps) {
  // El simulador de parcial solo se anuncia si ya está prendido. Apagado, ni el titular ni las herramientas lo nombran
  const showExam = examEnabled();
  // El catálogo y los cursos próximos se piden una vez y los usan la franja de materias y las tarjetas con precios
  const catalog = useLoaded(loadCatalog);
  const upcoming = useUpcomingCourses(loadUpcoming);
  const showPlans = plansEnabled();
  const showReferral = referralEnabled();
  const showBlog = blogEnabled();
  const navItems = useMemo<LandingNavItem[]>(
    () => [
      { id: 'catalogo', label: text.nav.catalog, to: catalogPath },
      { id: 'metodo', label: text.nav.method },
      ...(showPlans ? [{ id: 'planes', label: text.nav.plans }] : []),
      { id: 'preguntas', label: text.nav.faq },
      ...(showBlog ? [{ id: 'blog', label: text.nav.blog, to: blogPaths.index }] : []),
    ],
    [showPlans, showBlog],
  );
  const sectionIds = useMemo(
    () => navItems.filter((item) => !item.to).map((item) => item.id),
    [navItems],
  );
  const activeSection = useActiveSection(sectionIds);

  return (
    <div className="ld lm">
      <title>{t.app.documentTitle(text.documentTitle)}</title>

      <LandingNav items={navItems} activeSection={activeSection} />

      <section id="inicio" aria-labelledby="hero-title" className="lm-hero">
        <div className="ld-container lm-hero__wrap">
          <h1 id="hero-title" tabIndex={-1} className="lm-hero__title outline-none">
            {showExam ? text.title : text.titleWithoutExam}
          </h1>
          <div className="lm-hero__grid">
            <div className="lm-hero__copy">
              <p className="lm-hero__lead">{text.subtitle}</p>
              <div className="lm-hero__actions">
                <Link to={catalogPath} className="ld-btn ld-btn--navy ld-btn--lg lm-btn-main">
                  {text.catalogCta}
                  <ArrowRight aria-hidden className="lm-btn-main__arrow size-5" />
                </Link>
                <Link to={paths.signUp} className="ld-btn ld-btn--outline ld-btn--lg">
                  {text.cta}
                </Link>
              </div>
              <ul className="lm-facts" aria-label={text.factsLabel}>
                {text.facts.map((fact) => (
                  <li key={fact}>
                    <Check aria-hidden className="size-4" />
                    {fact}
                  </li>
                ))}
              </ul>
            </div>
            <ClassComposition />
          </div>
        </div>
      </section>

      <SubjectsBand state={catalog.state} upcoming={upcoming} />

      <LandingCatalog state={catalog.state} retry={catalog.retry} upcoming={upcoming} />

      <ToolsSection examEnabled={showExam} />

      <ScreensSection />

      <section id="metodo" aria-labelledby="metodo-titulo" className="lm-section">
        <div className="ld-container">
          <h2 id="metodo-titulo" className="lm-title">
            {text.methodTitle}
          </h2>
          <p className="lm-lead">{text.methodIntro}</p>
          <ol className="lm-method">
            {text.method.map(([title, description], index) => (
              <li key={title}>
                <span className="lm-method__num" aria-hidden>
                  {index + 1}
                </span>
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {showPlans ? <LandingPlans load={loadPlans} /> : null}

      {/* El fondo gris se alterna con el de las secciones vecinas */}
      {showReferral ? <ReferralSection paper={!showPlans} /> : null}

      <section
        id="preguntas"
        aria-labelledby="preguntas-titulo"
        className={`lm-section ${showPlans === showReferral ? 'lm-section--paper' : ''}`}
      >
        <div className="ld-container lm-split lm-split--faq">
          <div>
            <h2 id="preguntas-titulo" className="lm-title">
              {text.faqTitle}
            </h2>
            <p className="lm-lead">{text.faqIntro}</p>
            <p className="mt-6">
              <Link to={LEGAL_REFUNDS_PATH} className="lm-link">
                {text.refundsLink}
              </Link>
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {text.faq.map(([question, answer]) => (
              <details key={question} className="ld-faq lm-faq">
                <summary>
                  <span>{question}</span>
                  <ChevronDown aria-hidden className="ld-faq__chev" />
                </summary>
                <p className="ld-faq__answer">{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="final-titulo" className="lm-section">
        <div className="ld-container">
          <div className="lm-final">
            <h2 id="final-titulo">{text.finalTitle}</h2>
            <p>{text.finalText}</p>
            <div className="lm-final__actions">
              <Link to={paths.signUp} className="ld-btn ld-btn--white ld-btn--lg lm-btn-main">
                {text.cta}
                <ArrowRight aria-hidden className="lm-btn-main__arrow size-5" />
              </Link>
              <Link to={catalogPath} className="lm-final__link">
                {text.catalogCta}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="ld-footer">
        <div className="ld-container">
          <div className="ld-footer__grid">
            <div className="flex flex-col gap-4">
              <img
                src={logoDarkUrl}
                alt={BRAND.name}
                className="ld-footer__logo"
                width={297}
                height={64}
              />
              <p className="m-0 max-w-sm text-sm leading-relaxed">{BRAND.description}</p>
            </div>
            <div>
              <h2>{text.footer.sections}</h2>
              <ul>
                {navItems.map((item) => (
                  <li key={item.id}>
                    {item.to ? (
                      <Link to={item.to}>{item.label}</Link>
                    ) : (
                      <a href={`#${item.id}`}>{item.label}</a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h2>{text.footer.account}</h2>
              <ul>
                <li>
                  <Link to={paths.signUp}>{text.cta}</Link>
                </li>
                <li>
                  <Link to={paths.signIn}>{text.nav.login}</Link>
                </li>
                {/* La Ayuda, con las preguntas frecuentes y el contacto. Se lee sin cuenta */}
                <li>
                  <Link to={shellNavText.paths.help}>{shellNavText.nav.help}</Link>
                </li>
              </ul>
            </div>
            <div>
              <h2>{text.footer.legal}</h2>
              <ul>
                <li>
                  <Link to={screenPath('privacyNotice')}>{legalText.links.privacy}</Link>
                </li>
                <li>
                  <Link to={screenPath('terms')}>{legalText.links.terms}</Link>
                </li>
                <li>
                  <Link to={LEGAL_REFUNDS_PATH}>{text.footer.refunds}</Link>
                </li>
              </ul>
            </div>
          </div>
          <div className="ld-footer__bottom">
            <span>{BRAND.name}</span>
            <span>{text.documentTitle}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
