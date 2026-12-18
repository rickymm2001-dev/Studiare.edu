// Aviso de privacidad y términos y condiciones, como páginas públicas de la app (Fase G, G2, y B16).
// No piden sesión, porque el alumno los lee antes de crear su cuenta. Muestran, arriba y siempre, que
// son un borrador para revisión del abogado mientras Ricardo no diga que los aprobó. Donde falta un
// dato del responsable el alumno lee un texto neutro y nunca una marca de pendiente (fillLegal).
import { FileText } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { BRAND } from '@/config/brand';
import { readLegalIdentity, type LegalIdentity } from '@/config/legal';
import { useDocumentHead } from '@/features/blog/useDocumentHead';
import { legalText, type LegalDoc } from '@/i18n/legal';
import { legalLaneText } from '@/i18n/lanes/legal';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import { legalDocs } from '@/i18n/legalDocs';
import { t } from '@/i18n/es-MX';
import { ScreenHeader } from '@/app/layout/ScreenHeader';
import { screenPath } from '@/app/screens';
import { Card } from '@/ui/components/card';
import { legalLines } from './fillLegal';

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

function LegalPage({ docKey }: { docKey: ShownDoc }) {
  const doc: LegalDoc = legalDocs[docKey];
  const identity = readLegalIdentity();
  const others = (['privacy', 'terms', 'refunds'] as const).filter((key) => key !== docKey);
  // Cada página legal está en el sitemap, así que dice su propia dirección y descripción. Sin esto heredaría el
  // canonical fijo de index.html, que es la portada, y un buscador la tomaría por copia de ella
  useDocumentHead({
    description: legalLaneText.seo[docKey](BRAND.name),
    canonical: `${window.location.origin}${PATHS[docKey]}`,
    ogType: 'website',
  });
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
