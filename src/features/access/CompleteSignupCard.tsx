// Completa tu registro (B9 del plan del cambio). Un perfil que nació sin formulario, por ejemplo al entrar
// por primera vez desde Ya tengo cuenta con el correo o con Google, todavía no confirmó su edad ni aceptó
// el aviso. Antes de seguir lo hace aquí, con su nombre completo y su universidad si los quiere dar, la
// especialidad que busca, cómo nos conoció y los permisos opcionales. El alias no se pide, el perfil conserva el que
// tiene y se cambia en Configuración. Hasta guardar no se sube nada a la nube. Si no quiere, sale. El diseño es el de
// las pantallas de entrada (AuthFrame), sin barra ni dock (AppShell)
import { ChevronDown } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { useAccess } from '@/app/accessState';
import { useCloud } from '@/app/cloudState';
import { usePreferences } from '@/app/preferences';
import { useSignOut } from '@/app/signOut';
import { screenPath } from '@/app/screens';
import { takeSessionTicket } from '@/app/sessionEpoch';
import { isPregradoBuild } from '@/config/audience';
import { PRIVACY_NOTICE_VERSION } from '@/config/legal';
import { MINIMUM_AGE } from '@/config/signup';
import { signupMethodOf } from '@/data/analytics/catalog';
import { trackSignupCompleted } from '@/data/analytics/control';
import { recordPrivacyAcceptance } from '@/data/cloud/account';
import { loadCloud } from '@/data/cloud/client';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import { ACCOUNT_TEXT_MAX, type Account, type User } from '@/data/schemas/people';
import { completeSignup } from '@/data/usecases/account';
import { applyNewAccountDefaults, decideAllConsents } from '@/data/usecases/profile';
import { markTourPending } from '@/features/tour/steps';
import { consentTexts } from '@/i18n/consents';
import { t } from '@/i18n/es-MX';
import { legalText } from '@/i18n/legal';
import { Button } from '@/ui/components/button';
import { CheckboxField, TextField } from '@/ui/components/field';
import { SwitchField } from '@/ui/components/switch';
import { LoadingState } from '@/ui/states/states';
import { HeardFromFields, TargetSpecialtyField } from '../shared/SignupFields';
import {
  CONSENT_PURPOSES,
  EMPTY_HEARD_FROM,
  NO_CONSENTS,
  cleanIdentity,
  heardFromOf,
  type HeardFromDraft,
} from '../shared/signupDraft';
import { AuthFrame } from './AuthFrame';

export function CompleteSignupCard({ userId }: { userId: string }) {
  const api = useDataApi();
  const data = useLiveData(async () => {
    const [user, account] = await Promise.all([
      api.repos.users.get(userId),
      api.repos.accounts.get(userId),
    ]);
    return user && account ? { user, account } : null;
  }, [api.repos, userId]);
  if (data === null) return null;
  if (data === undefined) return <LoadingState />;
  // El formulario empieza con la especialidad, el nombre y la universidad que ya tiene el perfil
  return <CompleteSignupForm user={data.user} account={data.account} />;
}

function CompleteSignupForm({ user, account }: { user: User; account: Account }) {
  const api = useDataApi();
  const text = t.accounts.completeSignup;
  const signIn = usePreferences((state) => state.signIn);
  const signOut = useSignOut();
  const finishSignup = useAccess((store) => store.finishSignup);
  const cloudState = useCloud((store) => store.state);
  const [identity, setIdentity] = useState({
    fullName: account.fullName ?? null,
    university: account.university ?? null,
  });
  const [specialty, setSpecialty] = useState(account.targetSpecialty);
  const [heardFrom, setHeardFrom] = useState<HeardFromDraft>(EMPTY_HEARD_FROM);
  const [consents, setConsents] = useState(NO_CONSENTS);
  const [adult, setAdult] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'failed'>('idle');

  const answer = heardFromOf(heardFrom);

  const onSubmit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!adult || !privacy || answer === 'invalid' || status === 'saving') return;
    setStatus('saving');
    // Si el alumno sale sin completar mientras se guarda, el perfil no se vuelve a abrir al terminar (sessionEpoch.ts)
    const ticket = takeSessionTicket();
    try {
      // La especialidad, el nombre y la universidad entran como los del registro, sin fecha, y no pisan los de
      // la nube (H29)
      await completeSignup(api, account, {
        adultConfirmedAt: new Date().toISOString(),
        heardFrom: answer,
        targetSpecialty: specialty,
        ...cleanIdentity(identity),
      });
      // Aquí acepta el aviso. Cada finalidad queda bajo esta versión, prendida solo si la marcó (4.27)
      await decideAllConsents(api, user, consents);
      // Una cuenta nueva de pregrado empieza con la carga diaria de repasos de pregrado y no con la del ENARM
      await applyNewAccountDefaults(api, user);
      // La aceptación del aviso queda también en la nube, como al registrarse. Si la red falla, el
      // puente la registra al subir la cuenta, con la versión que quedó en este perfil
      if (cloudState.status === 'linked') {
        try {
          const cloud = await loadCloud();
          if (cloud) {
            await recordPrivacyAcceptance(
              cloud,
              cloudState.identity.authId,
              PRIVACY_NOTICE_VERSION,
            );
          }
        } catch {
          // Sigue. Lo de este navegador ya quedó guardado
        }
      }
      // Una cuenta nueva que acaba de completar su registro (B15, 1.5 y 4.1). Sin cómo nos conoció (D-132)
      trackSignupCompleted(consents.product_analytics, {
        method: signupMethodOf(
          cloudState.status === 'linked' ? cloudState.identity.provider : null,
        ),
        target_specialty_set: Boolean(specialty),
      });
      if (!ticket.current()) return;
      markTourPending(user.id);
      // Ya con su registro, este navegador abre su perfil y el puente sube la cuenta y sincroniza
      signIn(user.id);
      finishSignup();
    } catch {
      setStatus('failed');
    }
  };

  // Marca de un golpe la edad, el aviso y los permisos que se ven. Los que no se preguntan siguen apagados, y
  // nada se guarda hasta Guardar y empezar
  const acceptAll = () => {
    setAdult(true);
    setPrivacy(true);
    setConsents((current) => ({
      ...current,
      ...Object.fromEntries(CONSENT_PURPOSES.map((purpose) => [purpose, true])),
    }));
  };

  const nameField = (
    <TextField
      className="ax-field"
      label={t.accounts.identity.fullName}
      hint={text.fullNameHint}
      value={identity.fullName ?? ''}
      maxLength={ACCOUNT_TEXT_MAX}
      autoComplete="name"
      onChange={(event) => {
        setIdentity({ ...identity, fullName: event.target.value });
      }}
    />
  );
  const universityField = (
    <TextField
      className="ax-field"
      label={t.accounts.identity.university}
      hint={text.universityHint}
      value={identity.university ?? ''}
      maxLength={ACCOUNT_TEXT_MAX}
      autoComplete="organization"
      onChange={(event) => {
        setIdentity({ ...identity, university: event.target.value });
      }}
    />
  );
  const heardFromField = (
    <HeardFromFields
      hideCode
      className="ax-field"
      hint={text.heardHint}
      value={heardFrom}
      onChange={setHeardFrom}
      showErrors={submitted}
    />
  );
  const acceptAllButton = (className: string) => (
    <Button type="button" variant="secondary" className={className} onClick={acceptAll}>
      {text.acceptAll}
    </Button>
  );
  // La edad y el aviso, lo único obligatorio, con sus errores y los dos documentos completos
  const required = (
    <>
      <CheckboxField
        className="ax-check"
        label={t.accounts.signup.adultAccept(MINIMUM_AGE)}
        checked={adult}
        required
        onChange={(event) => {
          setAdult(event.target.checked);
        }}
      />
      {submitted && !adult ? (
        <p className="ax-status" role="alert">
          {t.accounts.signup.adultError(MINIMUM_AGE)}
        </p>
      ) : null}
      <CheckboxField
        className="ax-check"
        label={t.onboarding.privacyAccept}
        checked={privacy}
        required
        onChange={(event) => {
          setPrivacy(event.target.checked);
        }}
      />
      {submitted && !privacy ? (
        <p className="ax-status" role="alert">
          {t.onboarding.privacyError}
        </p>
      ) : null}
      <p className="ax-links">
        <Link to={screenPath('privacyNotice')} target="_blank" rel="noopener" className="ax-link">
          {legalText.onboarding.read}
          <span className="sr-only"> ({legalText.onboarding.newTab})</span>
        </Link>
        <Link to={screenPath('terms')} target="_blank" rel="noopener" className="ax-link">
          {legalText.onboarding.readTerms}
          <span className="sr-only"> ({legalText.onboarding.newTab})</span>
        </Link>
      </p>
    </>
  );
  const summary = (
    <details className="ax-summary">
      <summary>
        {text.noticeSummary}
        {isPregradoBuild() ? <ChevronDown aria-hidden /> : null}
      </summary>
      <p>{t.onboarding.privacyBody}</p>
    </details>
  );
  const failure = (
    <p role="alert" className="ax-status">
      {status === 'failed' ? text.failed : null}
    </p>
  );
  const saveButton = (className: string) => (
    <Button type="submit" className={className} disabled={status === 'saving'}>
      {status === 'saving' ? text.saving : text.save}
    </Button>
  );
  const leave = (
    <button type="button" className="ax-link" onClick={signOut}>
      {text.signOut}
    </button>
  );

  // Pregrado, en dos columnas. A la izquierda los datos y lo obligatorio, a la derecha los permisos opcionales. En el
  // teléfono los permisos van antes de los botones, para que nadie toque Aceptar todo sin haberlos visto
  if (isPregradoBuild()) {
    return (
      <AuthFrame layout="wide" title={text.title} lead={text.description} compact homeLink={false}>
        <form
          noValidate
          aria-label={text.title}
          className="ax-signup"
          onSubmit={(event) => void onSubmit(event)}
        >
          <div className="ax-fields">
            {nameField}
            <div className="ax-row">
              {universityField}
              {heardFromField}
            </div>
          </div>
          <div className="ax-signup__required">{required}</div>
          <div className="ax-signup__optional">
            <fieldset className="ax-group">
              <legend>{t.accounts.signup.consentsTitle}</legend>
              <p>{text.consentsNote}</p>
              {CONSENT_PURPOSES.map((purpose) => (
                <div key={purpose} className="ax-permit">
                  <SwitchField
                    label={consentTexts.purposes[purpose][0]}
                    hint={consentTexts.short[purpose]}
                    checked={consents[purpose]}
                    onChange={(checked) => {
                      setConsents({ ...consents, [purpose]: checked });
                    }}
                  />
                </div>
              ))}
            </fieldset>
            {summary}
          </div>
          <div className="ax-signup__actions">
            {failure}
            <div className="ax-signup__buttons">
              {saveButton('')}
              {acceptAllButton('')}
              {leave}
            </div>
          </div>
        </form>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame layout="single" title={text.title} lead={text.description} compact homeLink={false}>
      <form noValidate aria-label={text.title} onSubmit={(event) => void onSubmit(event)}>
        <div className="ax-fields">
          <div className="ax-row">
            {nameField}
            {universityField}
          </div>
          <TargetSpecialtyField className="ax-field" value={specialty} onChange={setSpecialty} />
          {heardFromField}
        </div>
        {acceptAllButton('ax-all')}
        {required}
        {summary}
        <fieldset className="ax-group">
          <legend>{t.accounts.signup.consentsTitle}</legend>
          <p>{text.consentsNote}</p>
          {CONSENT_PURPOSES.map((purpose) => (
            <CheckboxField
              key={purpose}
              className="ax-check"
              label={consentTexts.purposes[purpose][0]}
              hint={consentTexts.short[purpose]}
              checked={consents[purpose]}
              onChange={(event) => {
                setConsents({ ...consents, [purpose]: event.target.checked });
              }}
            />
          ))}
        </fieldset>
        {failure}
        {saveButton('ax-submit')}
      </form>
      <div className="ax-below">{leave}</div>
    </AuthFrame>
  );
}
