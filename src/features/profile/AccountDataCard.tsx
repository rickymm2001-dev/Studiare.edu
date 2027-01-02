// Tus datos (D-068, B3 del plan del cambio, comentarios 6 y 16). Perfil y cuenta juntos y de solo
// lectura. La especialidad que busca va a la vista, primero, porque la usa la comparación por
// especialidad (B9). La foto va en línea con el alias, sin franja gris (H11). Editar perfil abre todos
// los campos, alias, foto y los datos opcionales de la cuenta, con Guardar y Cancelar, y avisa si sales
// con cambios sin guardar. A un perfil viejo sin cuenta le pide su correo para crearla. El alumno de
// la demostración no tiene cuenta y solo cambia su alias.
// En pregrado los campos se editan en un cajón, para que la página no crezca, y los datos se leen en renglones de dos
// columnas. Guardar, Cancelar y el aviso de cambios sin guardar son los mismos. Cerrar el cajón con la X, con Escape o
// tocando fuera también pregunta si hay cambios.
import { Pencil, Save } from 'lucide-react';
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { pushAccountIfLinked } from '@/app/cloudState';
import { useDataApi } from '@/data/context';
import { AccountSchema, type Account } from '@/data/schemas/people';
import {
  addAccountToProfile,
  EMPTY_DETAILS,
  findAccountByEmail,
  normalizeEmail,
  updateAccount,
  type AccountDetails,
} from '@/data/usecases/account';
import { updateProfile } from '@/data/usecases/profile';
import { t } from '@/i18n/es-MX';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { timeZoneName } from '@/i18n/timeZoneName';
import { cn } from '@/ui/cn';
import { Avatar } from '@/ui/components/avatar';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import { SideDrawer } from '@/ui/components/side-drawer';
import { leavesSettingsTab } from '../settings/sections';
import type { ReadySession } from '../shared/RequireSession';
import { TargetSpecialtyField } from '../shared/SignupFields';
import { cleanIdentity } from '../shared/signupDraft';
import { UnsavedChangesAlert } from '../shared/UnsavedChangesAlert';
import { UnsavedChangesGuard } from '../shared/UnsavedChangesGuard';
import { AccountDetailsFields } from './AccountDetailsFields';
import { isPregradoBuild } from '@/config/audience';
import { accountRows, detailsOf, examDateLabel, sameDetails, specialtyName } from './accountView';
import { AvatarPicker } from './AvatarPicker';

interface Draft {
  alias: string;
  /** Solo para un perfil viejo sin cuenta, que la crea con su correo */
  email: string;
  details: AccountDetails;
}

type FieldError = { field: 'alias' | 'email'; text: string } | null;

export function AccountDataCard({
  session,
  account,
}: {
  session: ReadySession;
  account: Account | null;
}) {
  const api = useDataApi();
  const { user } = session;
  const text = t.settingsPage.profile;
  const pregrado = isPregradoBuild();
  const formId = useId();
  const saved = (): Draft => ({ alias: user.alias, email: '', details: detailsOf(account) });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>(saved);
  const [error, setError] = useState<FieldError>(null);
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  // Pregunta antes de cerrar el cajón con cambios sin guardar
  const [asking, setAsking] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  // Al salir de editar, el foco vuelve a Editar perfil para no perder el lugar con el teclado
  const returnFocus = useRef(false);
  useEffect(() => {
    if (editing || !returnFocus.current) return;
    returnFocus.current = false;
    editButton.current?.focus();
  }, [editing]);

  // El alumno de la demostración sin cuenta no tiene dónde guardar foto ni datos (D-076)
  const hasAccountFields = account !== null || !session.isDemo;
  const dirty =
    draft.alias.trim() !== user.alias ||
    draft.email.trim() !== '' ||
    !sameDetails(draft.details, detailsOf(account));

  const change = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setError(null);
    setStatus('');
  };

  const leaveEditing = (message: string) => {
    returnFocus.current = true;
    setEditing(false);
    setAsking(false);
    setError(null);
    setStatus(message);
  };

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    if (saving) return;
    const alias = draft.alias.trim();
    if (!alias) {
      setError({ field: 'alias', text: t.onboarding.aliasError });
      return;
    }
    const email = normalizeEmail(draft.email);
    const details = cleanIdentity(draft.details);
    // Sin cuenta, la foto y los datos solo se guardan creándola con un correo
    if (!account && !session.isDemo) {
      if (email === '' && !sameDetails(details, EMPTY_DETAILS)) {
        setError({ field: 'email', text: text.emailNeeded });
        return;
      }
      if (email !== '' && !AccountSchema.shape.email.safeParse(email).success) {
        setError({ field: 'email', text: t.account.emailError });
        return;
      }
    }
    setSaving(true);
    try {
      if (!account && !session.isDemo && email !== '' && (await findAccountByEmail(api, email))) {
        setError({ field: 'email', text: t.account.emailTaken });
        return;
      }
      if (alias !== user.alias) await updateProfile(api, user, { alias });
      if (account) {
        if (!sameDetails(details, detailsOf(account))) {
          await updateAccount(api, account, details);
        }
      } else if (!session.isDemo && email !== '') {
        // La fecha de la elección de foto la pone el caso de uso, solo si eligió foto (B2)
        await addAccountToProfile(api, { userId: user.id, email, details });
      }
      void pushAccountIfLinked(api, user.id);
      leaveEditing(text.saved);
    } catch {
      setStatus(text.failed);
    } finally {
      setSaving(false);
    }
  };

  // Lo que se lee del perfil, en dos columnas como los campos del diseño (D-150). El alias y el correo
  // primero, la especialidad a la vista (B9), la fecha del examen, la zona horaria con la que se
  // cuentan sus días de estudio y al final los datos opcionales de la cuenta. En pregrado la zona horaria cierra la lista
  const timeZoneRow = { label: t.settings.timeZone, value: timeZoneName(user.timeZone) };
  const rows = [
    { label: t.onboarding.alias, value: user.alias },
    { label: t.account.email, value: account?.email ?? text.noEmail },
    ...(hasAccountFields && !pregrado
      ? [
          {
            label: t.account.targetSpecialty,
            value: specialtyName(detailsOf(account)) ?? t.accounts.profile.specialtyEmpty,
          },
        ]
      : []),
    ...(pregrado ? [] : [{ label: text.examDate, value: examDateLabel(user) }]),
    ...(pregrado ? [] : [timeZoneRow]),
    ...accountRows(detailsOf(account), { withSpecialty: !hasAccountFields }),
    ...(pregrado ? [timeZoneRow] : []),
  ];

  const startEditing = () => {
    setDraft(saved());
    setError(null);
    setStatus('');
    setEditing(true);
  };
  const cancelEditing = () => {
    setDraft(saved());
    leaveEditing('');
  };

  const buttons = (
    <>
      <Button type="submit" form={formId} disabled={saving}>
        <Save aria-hidden />
        {saving ? text.saving : text.save}
      </Button>
      <Button type="button" variant="secondary" disabled={saving} onClick={cancelEditing}>
        {text.cancel}
      </Button>
    </>
  );

  const form = (
    <form
      id={formId}
      className="flex flex-col gap-5"
      onSubmit={(event) => void save(event)}
      noValidate
    >
      <TextField
        label={t.onboarding.alias}
        hint={t.onboarding.aliasHint}
        value={draft.alias}
        maxLength={40}
        autoComplete="nickname"
        // Al abrir la edición el foco va al primer campo
        autoFocus
        error={error?.field === 'alias' ? error.text : null}
        onChange={(event) => {
          change({ alias: event.target.value });
        }}
      />
      {account ? (
        <p className="flex flex-col text-sm">
          <span className="font-medium">{t.account.email}</span>
          <span className="text-fg-muted">{account.email}</span>
        </p>
      ) : session.isDemo ? (
        <p className="text-sm text-fg-muted">{text.demoNote}</p>
      ) : (
        <TextField
          label={t.account.email}
          hint={`${t.account.noAccount} ${t.account.emailHint}`}
          type="email"
          value={draft.email}
          autoComplete="email"
          error={error?.field === 'email' ? error.text : null}
          onChange={(event) => {
            change({ email: event.target.value });
          }}
        />
      )}
      {hasAccountFields ? (
        <>
          {/* La especialidad va primero y a la vista, porque con ella se compara al alumno (B9) */}
          <TargetSpecialtyField
            value={draft.details.targetSpecialty}
            onChange={(targetSpecialty) => {
              change({ details: { ...draft.details, targetSpecialty } });
            }}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="eyebrow mb-1 text-fg-muted">{t.account.avatarTitle}</legend>
            <AvatarPicker
              name={draft.alias.trim() || user.alias}
              value={draft.details.avatar}
              onChange={(avatar) => {
                change({ details: { ...draft.details, avatar } });
              }}
            />
          </fieldset>
          <AccountDetailsFields
            value={draft.details}
            withSpecialty={false}
            onChange={(details) => {
              change({ details });
            }}
          />
        </>
      ) : null}
      {pregrado ? null : <div className="flex flex-wrap items-center gap-2">{buttons}</div>}
      <UnsavedChangesGuard
        dirty={dirty && !saving}
        {...(pregrado ? { leaves: leavesSettingsTab } : {})}
      />
    </form>
  );

  if (pregrado) {
    return (
      <Card aria-labelledby="datos-titulo">
        <CardHeader className="mb-4 flex-row flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar
              name={user.alias}
              avatar={account?.avatar}
              className="size-16 shrink-0 bg-primary-soft text-2xl font-extrabold text-heading ring-0"
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <CardTitle id="datos-titulo">{text.title}</CardTitle>
              <CardDescription>{settingsTabsText.profile.optional}</CardDescription>
            </div>
          </div>
          <Button
            ref={editButton}
            size="sm"
            className="max-lg:min-h-touch max-sm:w-full"
            onClick={startEditing}
          >
            <Pencil aria-hidden />
            {text.edit}
          </Button>
        </CardHeader>
        <dl className="grid grid-cols-2 gap-x-6">
          {rows.map((row) => (
            <div
              key={row.label}
              // En el teléfono van de dos en dos. Solo el correo, que va primero, y la zona horaria ocupan todo lo ancho
              className={cn(
                'flex min-w-0 flex-col gap-0.5 border-t border-line py-3',
                row.label === t.account.email && 'max-sm:order-first max-sm:col-span-2',
                row.label === t.settings.timeZone && 'max-sm:col-span-2',
              )}
            >
              <dt className="text-sm text-fg-muted">{row.label}</dt>
              <dd
                className={cn(
                  'wrap-anywhere',
                  row.value === null ? 'text-fg-muted' : 'font-semibold text-fg',
                )}
              >
                {row.value ?? text.notSet}
              </dd>
            </div>
          ))}
        </dl>
        <p className="max-w-reading border-t border-line pt-3 text-sm text-fg-muted">
          {settingsTabsText.profile.visibility}
        </p>
        {/* Mientras se edita, lo que falla se dice dentro del cajón */}
        <p role="status" className={status && !editing ? 'mt-3 text-sm text-fg-muted' : 'sr-only'}>
          {editing ? '' : status}
        </p>
        <SideDrawer
          open={editing}
          onClose={() => {
            if (saving) return;
            if (dirty) setAsking(true);
            else cancelEditing();
          }}
          title={text.edit}
          icon={Pencil}
          closeLabel={settingsTabsText.profile.closeEdit}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            editButton.current?.focus();
          }}
          footer={<div className="flex flex-wrap items-center gap-2">{buttons}</div>}
        >
          {form}
          <p role="status" className={status ? 'mt-4 text-sm text-danger' : 'sr-only'}>
            {status}
          </p>
          <UnsavedChangesAlert
            open={asking}
            text={t.settingsPage.unsaved}
            onStay={() => {
              setAsking(false);
            }}
            onLeave={cancelEditing}
          />
        </SideDrawer>
      </Card>
    );
  }

  return (
    <Card aria-labelledby="datos-titulo" lift={false}>
      <CardHeader className="mb-4 flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-4">
          {/* La foto grande en círculo marino con las iniciales, o la foto que eligió (D-150) */}
          <Avatar
            name={user.alias}
            avatar={account?.avatar}
            className="size-16 shrink-0 bg-primary text-2xl font-extrabold text-primary-fg ring-0"
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            <CardTitle as="h3" id="datos-titulo">
              {text.title}
            </CardTitle>
            <CardDescription>{text.description}</CardDescription>
          </div>
        </div>
        {editing ? null : (
          <Button ref={editButton} variant="secondary" size="sm" onClick={startEditing}>
            <Pencil aria-hidden />
            {text.edit}
          </Button>
        )}
      </CardHeader>

      {editing ? (
        form
      ) : (
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {rows.map((row) => (
            <div key={row.label} className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-sm font-semibold text-fg">{row.label}</dt>
              <dd className="truncate text-fg-muted">{row.value ?? text.notSet}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* Un solo aviso para los dos modos, así el lector de pantalla oye Guardamos tu perfil */}
      <p role="status" className={status ? 'mt-3 text-sm text-fg-muted' : 'sr-only'}>
        {status}
      </p>
    </Card>
  );
}
