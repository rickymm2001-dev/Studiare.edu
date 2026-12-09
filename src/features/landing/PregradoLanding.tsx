// Portada de venta de pregrado (G1, D-152). Lo primero que ve quien no tiene sesión en la construcción de
// pregrado. Usa el diseño de la portada D-150, con la barra pizarra, el héroe en marino y azul cielo,
// bloques de esquinas grandes y el pie, y sus estilos de landing.css. No habla del ENARM ni trae precios,
// que viven en product_prices. Donde irá el catálogo hay un espacio (CatalogSlot) que llena el bloque de
// tienda. El texto vive en src/i18n/lanes/landing.ts. Los dos botones de crear cuenta y entrar llevan a las
// pantallas del carril de acceso
import {
  ArrowRight,
  BookOpenCheck,
  CalendarCheck,
  Check,
  ChevronDown,
  CircleHelp,
  ClipboardCheck,
  NotebookPen,
  PlayCircle,
  Timer,
} from 'lucide-react';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import logoDarkUrl from '@/assets/brand/studiare-logo-dark.png';
import { BRAND } from '@/config/brand';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { legalText } from '@/i18n/legal';
import { t } from '@/i18n/es-MX';
import { CatalogSlot } from './CatalogSlot';
import { MethodTabs } from './MethodTabs';
import { useActiveSection, useReveal } from './useReveal';
import './landing.css';

const text = landingLaneText.pregrado;
const paths = accessLaneText.paths;

/** Un ícono fijo por cada punto de Qué incluye, en el orden de la lista */
const INCLUDE_ICONS: ReactNode[] = [
  <PlayCircle key="video" />,
  <ClipboardCheck key="quiz" />,
  <NotebookPen key="notes" />,
  <BookOpenCheck key="review" />,
  <CalendarCheck key="advice" />,
  <Timer key="access" />,
];

const SECTION_IDS = ['inicio', 'incluye', 'metodo', 'catalogo'] as const;

const style = (vars: Record<string, string | number>) => vars as CSSProperties;

export function PregradoLanding() {
  const root = useRef<HTMLDivElement>(null);
  useReveal(root);
  const activeSection = useActiveSection(SECTION_IDS);
  const navItems: { id: (typeof SECTION_IDS)[number]; label: string }[] = [
    { id: 'inicio', label: text.nav.home },
    { id: 'incluye', label: text.nav.includes },
    { id: 'metodo', label: text.nav.method },
    { id: 'catalogo', label: text.nav.catalog },
  ];
  const markLight = style({ backgroundImage: `url(${logoDarkUrl})` });

  return (
    <div ref={root} className="ld">
      <title>{t.app.documentTitle(text.documentTitle)}</title>

      <header className="ld-topbar glass">
        <div className="ld-container ld-topbar__row">
          <a href="#inicio" className="ld-topbar__home" aria-label={BRAND.name}>
            <span className="ld-mark" style={markLight} aria-hidden />
          </a>
          <nav aria-label={text.nav.label} className="ld-nav">
            {navItems.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={activeSection === item.id ? 'true' : undefined}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <Link to={paths.signIn} className="ld-btn ld-btn--white">
            {text.nav.login}
          </Link>
        </div>
      </header>

      <section id="inicio" aria-labelledby="hero-title" className="ld-hero">
        <div className="ld-hero__grid">
          <div className="ld-hero__copy">
            <p className="ld-eyebrow ld-enter">{text.eyebrow}</p>
            <h1
              id="hero-title"
              tabIndex={-1}
              className="ld-hero__title ld-enter outline-none"
              style={style({ '--d': '80ms' })}
            >
              <span className="ld-hero__title-top">{text.titleTop}</span>{' '}
              <span className="ld-hero__title-year">{text.titleHighlight}</span>
            </h1>
            <hr className="ld-hero__rule ld-enter" style={style({ '--d': '160ms' })} />
            <p className="ld-hero__tagline ld-enter" style={style({ '--d': '220ms' })}>
              {text.tagline}
            </p>
            <p className="ld-hero__subtitle ld-enter" style={style({ '--d': '280ms' })}>
              {text.subtitle}
            </p>
            <div className="ld-hero__actions ld-enter" style={style({ '--d': '360ms' })}>
              <Link to={paths.signUp} className="ld-btn ld-btn--sky">
                {text.cta}
              </Link>
              <Link to={paths.signIn} className="ld-btn ld-btn--navy">
                {text.login}
              </Link>
            </div>
            <p className="ld-hero__trust ld-enter" style={style({ '--d': '420ms' })}>
              {text.trust}
            </p>
          </div>
          <div
            className="ld-hero__visual ld-hero__visual--list ld-enter"
            style={style({ '--d': '200ms' })}
          >
            <ul aria-label={text.includesTitle}>
              {text.subjects.map((subject) => (
                <li key={subject}>
                  <Check aria-hidden className="size-5" />
                  {subject}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="incluye" aria-labelledby="incluye-titulo" className="ld-section">
        <div className="ld-container">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14">
            <div data-reveal="">
              <span className="ld-kicker">{text.nav.includes}</span>
              <h2 id="incluye-titulo" className="ld-title">
                {text.includesTitle}
              </h2>
              <p className="ld-lead ld-muted">{text.includesIntro}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {text.includes.map(([title, description], index) => (
                <article
                  key={title}
                  className="ld-feature"
                  data-reveal=""
                  style={style({ '--i': index })}
                >
                  <span aria-hidden className="ld-icon">
                    {INCLUDE_ICONS[index]}
                  </span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="metodo" aria-labelledby="metodo-titulo" className="ld-section pt-0">
        <div className="ld-container">
          <div data-reveal="">
            <h2 id="metodo-titulo" className="ld-title">
              {text.methodTitle}
            </h2>
            <p className="ld-lead">{text.methodIntro}</p>
          </div>
          <MethodTabs items={text.method} label={text.methodLabel} />
        </div>
      </section>

      <section
        id="catalogo"
        aria-labelledby="catalogo-titulo"
        className="ld-section ld-section--sage"
      >
        <div className="ld-container" data-reveal="">
          <span className="ld-kicker">{text.nav.catalog}</span>
          <h2 id="catalogo-titulo" className="ld-title">
            {text.catalog.title}
          </h2>
          <p className="ld-lead ld-muted">{text.catalog.intro}</p>
          <CatalogSlot />
        </div>
      </section>

      <section aria-labelledby="preguntas" className="ld-section">
        <div className="ld-container">
          <div data-reveal="">
            <h2 id="preguntas" className="ld-title">
              <CircleHelp aria-hidden className="mr-2 inline size-7 align-[-0.15em]" />
              {text.faqTitle}
            </h2>
          </div>
          <div className="mt-8 flex flex-col gap-3">
            {text.faq.map(([question, answer], index) => (
              <details
                key={question}
                className="ld-faq"
                data-reveal=""
                style={style({ '--i': index })}
              >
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

      <section aria-labelledby="final-titulo" className="ld-section pt-0">
        <div className="ld-container">
          <div className="ld-final" data-reveal="">
            <div className="ld-final__light ld-final__light--sky" aria-hidden />
            <div className="ld-final__light ld-final__light--peach" aria-hidden />
            <h2 id="final-titulo">{text.finalTitle}</h2>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link to={paths.signUp} className="ld-btn ld-btn--white ld-btn--lg">
                {text.cta}
                <ArrowRight aria-hidden className="size-5" />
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
                    <a href={`#${item.id}`}>{item.label}</a>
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
