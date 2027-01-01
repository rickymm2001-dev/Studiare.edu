// Configuración, sección Privacidad (Fase E bloque E6, D-101, B3 del plan del cambio). El alumno da
// o retira cada consentimiento por separado cuando quiera, lee el aviso de privacidad, exporta sus
// datos y borra sus datos o su cuenta. La captura del puntaje oficial pasó a Progreso y su permiso,
// la mejora anónima, se queda aquí.
import { useState } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import type { ConsentPurposeSchema } from '@/data/schemas/common';
import { changeConsent } from '@/data/usecases/privacy';
import { currentConsents } from '@/data/usecases/profile';
import { consentTexts, privacyHint } from '@/i18n/consents';
import { t } from '@/i18n/es-MX';
import { studentSyncTexts } from '@/i18n/studentSync';
import { legalText } from '@/i18n/legal';
import { cn } from '@/ui/cn';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { CheckboxField } from '@/ui/components/field';
import { SwitchField } from '@/ui/components/switch';
import { afterPartyConsentChange } from '../party/cloudConsent';
import type { ReadySession } from '../shared/RequireSession';
import { CONSENT_PURPOSES } from '../shared/signupDraft';
import { SurveyPrivacyLine } from '../survey/SurveyPrivacyLine';
import { DataSection } from './DataSection';
import type { z } from 'zod';

type Purpose = z.infer<typeof ConsentPurposeSchema>;

export function PrivacySection({ session }: { session: ReadySession }) {
  return (
    <div className="gap-3 lg:columns-2 [&>*]:break-inside-avoid [&>*:not(:last-child)]:mb-3">
      <ConsentsCard session={session} />
      <DataSection session={session} />
      {/* La encuesta de los primeros días (B18). Sin la línea si está apagada o no le toca */}
      {session.isDemo || isPregradoBuild() ? null : <SurveyPrivacyLine />}
    </div>
  );
}

/** Los permisos opcionales. En pregrado cada uno es un interruptor y en el ENARM una casilla. Guardan lo mismo */
export function ConsentsCard({ session }: { session: ReadySession }) {
  const api = useDataApi();
  const { user } = session;
  const consents = useLiveData(() => currentConsents(api, user.id), [api.repos, user.id]);
  const [status, setStatus] = useState('');
  // Lo que el alumno acaba de pedir se muestra de inmediato y vale mientras la lectura de la base sea
  // la misma de antes del cambio. Cuando la base responde, la lectura es otra y manda ella
  const [asked, setAsked] = useState<{
    purpose: Purpose;
    granted: boolean;
    base: typeof consents;
  } | null>(null);
  const shown = (purpose: Purpose) =>
    asked?.purpose === purpose && asked.base === consents ? asked.granted : consents?.[purpose];
  const pregrado = isPregradoBuild();
  const change = (purpose: Purpose, granted: boolean) => {
    setStatus('');
    setAsked({ purpose, granted, base: consents });
    changeConsent(api, user, purpose, granted).then(
      async () => {
        // Retirar el permiso de Party saca de los grupos de la nube (B7)
        if (purpose === 'party') await afterPartyConsentChange(granted);
        setStatus(t.settings.privacy.consentSaved);
      },
      () => {
        setAsked(null);
        setStatus(t.settings.privacy.consentError);
      },
    );
  };
  const legalLink = pregrado
    ? 'font-semibold text-primary-ink underline underline-offset-2'
    : 'underline underline-offset-4';
  return (
    <Card aria-labelledby="consentimientos-titulo">
      <CardHeader>
        <CardTitle as={pregrado ? 'h2' : 'h3'} id="consentimientos-titulo">
          {t.settings.privacy.consentsTitle}
        </CardTitle>
        <CardDescription>{t.settings.privacy.consentsDescription}</CardDescription>
      </CardHeader>
      <fieldset
        className={
          pregrado
            ? 'flex flex-col divide-y divide-line border-y border-line [&>div]:py-3.5'
            : 'flex flex-col gap-3'
        }
      >
        <legend className="sr-only">{t.settings.privacy.consentsTitle}</legend>
        {CONSENT_PURPOSES.map((purpose) => {
          const [label] = consentTexts.purposes[purpose];
          if (pregrado) {
            return (
              <SwitchField
                key={purpose}
                label={label}
                hint={privacyHint(purpose)}
                checked={shown(purpose) ?? false}
                disabled={consents === undefined}
                onChange={(granted) => {
                  change(purpose, granted);
                }}
              />
            );
          }
          return (
            <CheckboxField
              key={purpose}
              label={label}
              hint={privacyHint(purpose)}
              checked={shown(purpose) ?? false}
              disabled={consents === undefined}
              onChange={(event) => {
                change(purpose, event.target.checked);
              }}
            />
          );
        })}
      </fieldset>
      <p role="status" className={cn('text-sm text-fg-muted', pregrado && status && 'mt-3')}>
        {status}
      </p>
      {/* El puntaje oficial del ENARM no existe en pregrado (G1) */}
      {isPregradoBuild() ? null : (
        <>
          <p className="mt-3 text-sm text-fg-muted">{studentSyncTexts.officialScoreStaysHere}</p>
          <p className="mt-2 text-sm text-fg-muted">
            {t.settingsPage.privacy.scoreInProgress}{' '}
            <Link
              to={screenPath('progress')}
              className="font-semibold text-primary-ink underline underline-offset-2"
            >
              {t.settingsPage.privacy.goToProgress}
            </Link>
          </p>
        </>
      )}
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link to={screenPath('privacyNotice')} className={legalLink}>
          {legalText.links.privacy}
        </Link>
        <Link to={screenPath('terms')} className={legalLink}>
          {legalText.links.terms}
        </Link>
      </p>
    </Card>
  );
}
