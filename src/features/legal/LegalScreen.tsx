// Aviso de privacidad y términos y condiciones, como páginas públicas de la app (Fase G, G2, y B16).
// No piden sesión, porque el alumno los lee antes de crear su cuenta. Muestran, arriba y siempre, que
// son un borrador para revisión del abogado mientras Ricardo no diga que los aprobó. Donde falta un
// dato del responsable el alumno lee un texto neutro y nunca una marca de pendiente (fillLegal).
import { ChevronDown, FileText, TriangleAlert } from 'lucide-react';
import { Fragment, useEffect, useMemo, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { BRAND } from '@/config/brand';
import { readLegalIdentity, type LegalIdentity } from '@/config/legal';
import { useDocumentHead } from '@/features/blog/useDocumentHead';
import { legalText, type LegalDoc, type LegalSection } from '@/i18n/legal';
import { legalLaneText } from '@/i18n/lanes/legal';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { legalDocs } from '@/i18n/legalDocs';
import { t } from '@/i18n/es-MX';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { cn } from '@/ui/cn';
import { Card } from '@/ui/components/card';
import { segmentedItem, segmentedList } from '@/ui/components/segmented-classes';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { scrollToElement } from '@/ui/scroll';
import { anchorOf, legalLines } from './fillLegal';
import { BackToTop, SectionNav } from './SectionNav';

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** El texto ya lleno, con los correos configurados como enlaces para escribir */
function Text({ value, identity }: { value: string; identity: LegalIdentity }): ReactNode {
  const present = [...new Set([identity.privacyEmail, identity.email])].filter(
    (email): email is string => email !== null && value.includes(email),
  );
  if (present.length === 0) return value;
  // El grupo de captura deja los correos en las partes impares del split
  const parts = value.split(new RegExp(`(${present.map(escapeRegExp).join('|')})`));
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <a key={index} href={`mailto:${part}`} className="font-semibold underline underline-offset-4">
        {part}
      </a>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}

/** Las líneas que lee el alumno, ya llenas. Las que dependen de un dato que falta no van */
const studentLines = (lines: readonly string[] | undefined, identity: LegalIdentity) =>
  legalLines(lines, identity, 'student');

/** Los documentos que la app muestra. El acuerdo de promotores no está, porque se firma aparte */
type ShownDoc = 'privacy' | 'terms' | 'refunds';

const TITLES: Record<ShownDoc, string> = {
  privacy: t.screens.privacyNotice.title,
  terms: t.screens.terms.title,
  refunds: legalLaneText.refunds.title,
};

const PATHS: Record<ShownDoc, string> = {
  privacy: screenPath('privacyNotice'),
  terms: screenPath('terms'),
  refunds: LEGAL_REFUNDS_PATH,
};

const LINK_LABELS: Record<ShownDoc, string> = {
  privacy: legalText.links.privacy,
  terms: legalText.links.terms,
  refunds: legalLaneText.links.refunds,
};

const DOC_KEYS = ['privacy', 'terms', 'refunds'] as const;

function LegalPage({ docKey }: { docKey: ShownDoc }) {
  // Cada página legal está en el sitemap, así que dice su propia dirección y descripción. Sin esto heredaría el
  // canonical fijo de index.html, que es la portada, y un buscador la tomaría por copia de ella
  useDocumentHead({
    description: legalLaneText.seo[docKey](BRAND.name),
    canonical: `${window.location.origin}${PATHS[docKey]}`,
    ogType: 'website',
  });
  return isPregradoBuild() ? <LegalSheet docKey={docKey} /> : <EnarmLegalPage docKey={docKey} />;
}

/** El principio de un punto, como Pago único, en negritas. Solo si es corto y le sigue otra frase. El texto no cambia */
const LEAD = /^((?:\S+ ){0,4}[^\s.]+\.) (?=\S)/;

function Bullet({ value, identity }: { value: string; identity: LegalIdentity }) {
  const lead = LEAD.exec(value)?.[1];
  if (lead === undefined || lead.includes('@')) return <Text value={value} identity={identity} />;
  return (
    <>
      <b className="font-semibold text-fg">{lead}</b>
      <Text value={value.slice(lead.length)} identity={identity} />
    </>
  );
}

function SectionBody({ section, identity }: { section: LegalSection; identity: LegalIdentity }) {
  return (
    <>
      {studentLines(section.paragraphs, identity).map((paragraph) => (
        <p key={paragraph} className="m-0">
          <Text value={paragraph} identity={identity} />
        </p>
      ))}
      {section.bullets ? (
        <ul className="m-0 flex list-disc flex-col gap-2.5 pl-5 marker:text-fg-muted">
          {studentLines(section.bullets, identity).map((bullet) => (
            <li key={bullet}>
              <Bullet value={bullet} identity={identity} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/**
 * Un texto legal en pregrado. Los tres documentos van en pestañas, que son enlaces a sus rutas de siempre. En
 * computadora el texto va seguido en una hoja con su índice a un lado. En el teléfono cada sección se pliega y la primera
 * empieza abierta. Un enlace a una sección la abre
 */
function LegalSheet({ docKey }: { docKey: ShownDoc }) {
  const doc: LegalDoc = legalDocs[docKey];
  const sections = useMemo(
    () => doc.sections.map((section) => ({ ...section, id: anchorOf(section.id) })),
    [doc],
  );
  const identity = readLegalIdentity();
  const wide = useMediaQuery(DESKTOP_QUERY);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash.length < 2) return;
    const target = document.getElementById(hash.slice(1));
    if (target instanceof HTMLDetailsElement) target.open = true;
    scrollToElement(target);
  }, [hash, wide]);

  const intro = (
    <>
      <p
        role="note"
        className="m-0 flex items-start gap-2.5 rounded-md bg-warning-soft px-4 py-3 text-base text-fg"
      >
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
        <span>{legalText.draftNotice}</span>
      </p>
      <p className="mt-1 mb-0 text-base text-fg-muted">
        {legalText.updated(doc.updated)}. {legalText.version(doc.version)}
      </p>
      {studentLines(doc.intro, identity).map((paragraph) => (
        <p key={paragraph} className="m-0">
          <Text value={paragraph} identity={identity} />
        </p>
      ))}
    </>
  );
  const home = (
    <Link
      to={screenPath('home')}
      className="inline-flex min-h-11 items-center self-start text-base font-semibold text-primary-ink underline underline-offset-4 hover:decoration-2"
    >
      {legalText.links.backHome}
    </Link>
  );

  return (
    <>
      <ScreenHeader title={TITLES[docKey]} />
      <nav
        aria-label={legalText.links.legal}
        className="max-lg:sticky max-lg:top-app-bar max-lg:z-10 max-lg:-mx-4 max-lg:bg-canvas max-lg:px-4 max-lg:py-2 print:hidden"
      >
        {/* El mismo estilo de las pestañas de Configuración, la activa en pastel con borde cielo */}
        <div
          className={cn(
            segmentedList,
            'border border-line bg-surface max-lg:flex max-lg:flex-nowrap',
          )}
        >
          {DOC_KEYS.map((key) => (
            <Link
              key={key}
              to={PATHS[key]}
              aria-label={LINK_LABELS[key]}
              aria-current={key === docKey ? 'page' : undefined}
              className={segmentedItem(
                key === docKey,
                cn(
                  'whitespace-nowrap max-lg:min-h-11 max-lg:min-w-0 max-lg:flex-1 max-lg:px-1.5',
                  key === docKey &&
                    'border-indicator bg-primary-soft shadow-none dark:bg-primary-soft',
                ),
              )}
            >
              <span className="lg:hidden">{legalLaneText.tabs[key]}</span>
              <span className="max-lg:hidden">{LINK_LABELS[key]}</span>
            </Link>
          ))}
        </div>
      </nav>
      {wide ? (
        <div className="grid grid-cols-[13rem_minmax(0,1fr)] gap-6 xl:grid-cols-[16.5rem_minmax(0,1fr)] print:block">
          <SectionNav sections={sections} />
          <Card className="px-10 py-8">
            <div className="mx-auto flex max-w-[70ch] flex-col gap-3 text-xl leading-[1.65] text-fg-muted">
              {intro}
              {sections.map((section) => (
                <section
                  key={section.id}
                  id={section.id}
                  aria-labelledby={`legal-${section.id}`}
                  className="flex flex-col gap-3 pt-5"
                >
                  <h2 id={`legal-${section.id}`} className="m-0 text-2xl font-bold text-fg">
                    {section.title}
                  </h2>
                  <SectionBody section={section} identity={identity} />
                </section>
              ))}
              {home}
            </div>
          </Card>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-reading flex-col gap-3 text-xl leading-relaxed text-fg-muted">
          {intro}
          <div className="mt-2 border-b border-line">
            {sections.map((section, index) => (
              <details
                key={section.id}
                id={section.id}
                open={index === 0}
                className="group scroll-mt-20 border-t border-line"
              >
                <summary className="flex min-h-13 cursor-pointer list-none items-center gap-3 rounded-sm py-2 text-fg group-open:text-heading [&::-webkit-details-marker]:hidden">
                  <h2 className="m-0 min-w-0 flex-1 text-xl font-semibold tracking-normal">
                    {section.title}
                  </h2>
                  <ChevronDown
                    aria-hidden
                    className="size-5 shrink-0 text-fg-muted transition-transform group-open:rotate-180"
                  />
                </summary>
                <div className="flex flex-col gap-3 pb-5">
                  <SectionBody section={section} identity={identity} />
                </div>
              </details>
            ))}
          </div>
          {home}
          <BackToTop />
        </div>
      )}
    </>
  );
}

/** La página del ENARM, que se queda como estaba */
function EnarmLegalPage({ docKey }: { docKey: ShownDoc }) {
  const doc: LegalDoc = legalDocs[docKey];
  const identity = readLegalIdentity();
  const others = DOC_KEYS.filter((key) => key !== docKey);
  return (
    <>
      <ScreenHeader title={TITLES[docKey]} description={legalText.updated(doc.updated)} />
      <div className="mx-auto flex w-full max-w-reading flex-col gap-4">
        <p
          role="note"
          className="flex items-start gap-2 rounded-lg border border-sim-line bg-sim px-3 py-2 text-sm text-sim-fg"
        >
          <FileText aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{legalText.draftNotice}</span>
        </p>

        <p className="text-sm text-fg-muted">{legalText.version(doc.version)}</p>
        {studentLines(doc.intro, identity).map((paragraph) => (
          <p key={paragraph}>
            <Text value={paragraph} identity={identity} />
          </p>
        ))}

        <nav aria-label={legalText.links.contents}>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            {doc.sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="underline underline-offset-4">
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {doc.sections.map((section) => (
          <Card key={section.id} aria-labelledby={`legal-${section.id}`} id={section.id}>
            <h2 id={`legal-${section.id}`} className="text-lg font-semibold">
              {section.title}
            </h2>
            {studentLines(section.paragraphs, identity).map((paragraph) => (
              <p key={paragraph}>
                <Text value={paragraph} identity={identity} />
              </p>
            ))}
            {section.bullets ? (
              <ul className="list-disc space-y-1.5 pl-5">
                {studentLines(section.bullets, identity).map((bullet) => (
                  <li key={bullet}>
                    <Text value={bullet} identity={identity} />
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        ))}

        <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {others.map((other) => (
            <Link key={other} to={PATHS[other]} className="underline underline-offset-4">
              {LINK_LABELS[other]}
            </Link>
          ))}
          <Link to={screenPath('home')} className="underline underline-offset-4">
            {legalText.links.backHome}
          </Link>
        </p>
      </div>
    </>
  );
}

export const PrivacyNoticeScreen = () => <LegalPage docKey="privacy" />;
export const TermsScreen = () => <LegalPage docKey="terms" />;
export const RefundsScreen = () => <LegalPage docKey="refunds" />;
