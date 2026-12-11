// Portada de venta de pregrado, dirección Lámina del rediseño de marca. Lo primero que ve quien no tiene sesión en
// la construcción de pregrado. Todo en Plus Jakarta Sans, sin serif, marino y cielo del logo, y
// un solo momento de movimiento, las tres capas de la ilustración del héroe que se acomodan al cargar. Lo demás solo
// se mueve cuando la persona lo toca. No habla del ENARM ni trae precios, que viven en product_prices y los muestra el
// catálogo (CatalogSlot). Solo promete lo que ya existe. El texto vive en src/i18n/lanes/landing.ts
import {
  ArrowRight,
  BookOpenCheck,
  CalendarRange,
  Check,
  ChevronDown,
  ClipboardCheck,
  CreditCard,
  NotebookPen,
  PlayCircle,
  type LucideIcon,
} from 'lucide-react';
import { type CSSProperties } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import logoDarkUrl from '@/assets/brand/studiare-logo-dark.png';
import { BRAND } from '@/config/brand';
import { accessLaneText } from '@/i18n/lanes/access';
import { landingLaneText } from '@/i18n/lanes/landing';
import { legalText } from '@/i18n/legal';
import { t } from '@/i18n/es-MX';
import { CatalogSlot } from './CatalogSlot';
import { InstructorsSection } from './InstructorsSection';
import { ScreensSection } from './ScreensSection';
import { useActiveSection } from './useReveal';
import './landing.css';
import './lamina.css';

const text = landingLaneText.pregrado;
const paths = accessLaneText.paths;

/** Un ícono por cada punto de Qué incluye, en el orden de la lista */
const INCLUDE_ICONS: LucideIcon[] = [
  PlayCircle,
  ClipboardCheck,
  NotebookPen,
  BookOpenCheck,
  CreditCard,
  CalendarRange,
];

const SECTION_IDS = ['catalogo', 'metodo', 'incluye', 'preguntas'] as const;

const style = (vars: Record<string, string | number>) => vars as CSSProperties;

/** Tres marcos, uno dentro de otro, como se ordena una materia. Es una ilustración, sin productos ni precios */
function LevelsArt() {
  const art = text.levelsArt;
  const [subject, block, lesson] = art.layers;
  return (
    <figure className="lm-art" aria-labelledby="lm-art-caption">
      <div className="lm-art__layer lm-art__layer--subject" style={style({ '--d': '120ms' })}>
        <p className="lm-art__name">{subject[0]}</p>
        <p className="lm-art__desc">{subject[1]}</p>
        <div className="lm-art__layer lm-art__layer--block" style={style({ '--d': '380ms' })}>
          <p className="lm-art__name">{block[0]}</p>
          <p className="lm-art__desc">{block[1]}</p>
          <div className="lm-art__layer lm-art__layer--lesson" style={style({ '--d': '640ms' })}>
            <span className="lm-art__play" aria-hidden>
              <PlayCircle />
            </span>
            <span>
              <span className="lm-art__name">{lesson[0]}</span>
              <span className="lm-art__desc">{lesson[1]}</span>
            </span>
            <span className="lm-art__check" aria-hidden>
              <Check />
            </span>
          </div>
        </div>
      </div>
      <figcaption id="lm-art-caption" className="lm-art__note">
        <span className="sr-only">{art.label}. </span>
        {art.note}
      </figcaption>
    </figure>
  );
}

export function PregradoLanding() {
  const activeSection = useActiveSection(SECTION_IDS);
  const navItems: { id: (typeof SECTION_IDS)[number]; label: string }[] = [
    { id: 'catalogo', label: text.nav.catalog },
    { id: 'metodo', label: text.nav.method },
    { id: 'incluye', label: text.nav.includes },
    { id: 'preguntas', label: text.nav.faq },
  ];
  const markLight = style({ backgroundImage: `url(${logoDarkUrl})` });

  return (
    <div className="ld lm">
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

      <section id="inicio" aria-labelledby="hero-title" className="lm-hero">
        <div className="ld-container lm-hero__grid">
          <div className="lm-hero__copy">
            <p className="lm-hero__eyebrow">{text.eyebrow}</p>
            <h1 id="hero-title" tabIndex={-1} className="lm-hero__title outline-none">
              {text.title}
            </h1>
            <p className="lm-hero__lead">{text.subtitle}</p>
            <div className="lm-hero__actions">
              <Link to={paths.signUp} className="ld-btn ld-btn--navy ld-btn--lg lm-btn-main">
                {text.cta}
                <ArrowRight aria-hidden className="lm-btn-main__arrow size-5" />
              </Link>
              <Link to={paths.signIn} className="lm-link">
                {text.login}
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
          <LevelsArt />
        </div>
      </section>

      <section aria-labelledby="materias-titulo" className="lm-band">
        <div className="ld-container">
          <h2 id="materias-titulo" className="sr-only">
            {text.subjectsLabel}
          </h2>
          <ul className="lm-band__list">
            {text.subjects.map((subject) => (
              <li key={subject}>{subject}</li>
            ))}
          </ul>
        </div>
      </section>

      <section id="catalogo" aria-labelledby="catalogo-titulo" className="lm-section">
        <div className="ld-container">
          <div className="lm-split">
            <div>
              <h2 id="catalogo-titulo" className="lm-title">
                {text.catalog.title}
              </h2>
              <p className="lm-lead">{text.catalog.intro}</p>
            </div>
            <ol className="lm-steps-up" aria-label={text.levelsArt.label}>
              {text.catalog.levels.map(([name, description], index) => (
                <li key={name} style={style({ '--i': index })}>
                  <h3>{name}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ol>
          </div>
          <CatalogSlot />
        </div>
      </section>

      <InstructorsSection />

      <section id="metodo" aria-labelledby="metodo-titulo" className="lm-section lm-section--paper">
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

      <ScreensSection />

      <section id="incluye" aria-labelledby="incluye-titulo" className="lm-section">
        <div className="ld-container">
          <h2 id="incluye-titulo" className="lm-title">
            {text.includesTitle}
          </h2>
          <p className="lm-lead">{text.includesIntro}</p>
          <ul className="lm-includes">
            {text.includes.map(([title, description], index) => {
              const Icon = INCLUDE_ICONS[index] ?? Check;
              return (
                <li key={title}>
                  <span className="lm-includes__icon" aria-hidden>
                    <Icon />
                  </span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section
        id="preguntas"
        aria-labelledby="preguntas-titulo"
        className="lm-section lm-section--paper"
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
            <Link to={paths.signUp} className="ld-btn ld-btn--white ld-btn--lg lm-btn-main">
              {text.cta}
              <ArrowRight aria-hidden className="lm-btn-main__arrow size-5" />
            </Link>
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
