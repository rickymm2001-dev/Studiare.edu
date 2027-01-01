// Lo de adentro de la pestaña Reglas, en Ajustes. La lista a la izquierda y el formulario de la elegida a la derecha. En el
// teléfono la lista es un selector. Todos los formularios quedan puestos, así que cambiar de regla no pierde lo tecleado y la
// lista dice cuál tiene algo sin guardar. El rango de cada campo va a la vista. Guardar
// pide confirmar con la lista de lo que cambia y pasa por una función de la base que valida otra vez y deja su renglón en
// la bitácora. Las reglas de dinero solo se leen. Si el servidor todavía no tiene la función, todo se ve y nada se cambia
import { useEffect, useEffectEvent, useState } from 'react';
import {
  EMAIL_SENDING_RULES,
  MONEY_SETTING_KEYS,
  RULE_KEYS,
  VIDEO_FALLBACK_RULE,
  ruleFields,
  type RuleKey,
} from '@/data/admin/settings/rules';
import type { AdminSettingsApi, RulePatch, SettingValues } from '@/data/admin/settings/types';
import { adminSettingsText } from '@/i18n/lanes/adminSettings';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { CheckboxField, SelectField, TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ActionNote, ConfirmPanel, FailureNotice } from '../CourseAdminShared';
import { failureText, useActionNote, useCourseAdminLoad } from '../courseAdminState';
import {
  checkDraft,
  currentValues,
  describePatch,
  draftOf,
  ruleText,
  showSettingValue,
  type RuleDraft,
} from './rulesForm';

const copy = adminSettingsText.rules;
const money = adminSettingsText.money;
// Los campos de dinero que no se conocen salen con el nombre que tienen en el servidor
const moneyFields: Readonly<Record<string, string>> = money.fields;
const ALL_KEYS: readonly string[] = [...RULE_KEYS, ...MONEY_SETTING_KEYS];

type Choice = RuleKey | 'money';
const CHOICES: readonly Choice[] = [...RULE_KEYS, 'money'];
const nameOf = (choice: Choice) => (choice === 'money' ? money.title : ruleText(choice).title);

export function RulesSection({
  api,
  writable,
  onUnavailable,
}: {
  api: Pick<AdminSettingsApi, 'readSettings' | 'updateSetting'>;
  writable: boolean;
  onUnavailable: () => void;
}) {
  const [chosen, setChosen] = useState<Choice>('device_policy');
  const [dirty, setDirty] = useState<readonly RuleKey[]>([]);
  const settings = useCourseAdminLoad(() => api.readSettings(ALL_KEYS), 'rules');
  if (settings.state.status === 'loading') return <LoadingState />;
  if (settings.state.status === 'failed') {
    return <FailureNotice failure={settings.state.failure} onRetry={settings.reload} />;
  }
  const values = settings.state.value;
  return (
    <div className="@container flex flex-col gap-4">
      <p className="m-0 text-sm text-fg-muted">{copy.intro}</p>
      <SelectField
        label={copy.pick}
        className="@3xl:hidden"
        value={chosen}
        onChange={(event) => {
          const next = CHOICES.find((choice) => choice === event.currentTarget.value);
          if (next) setChosen(next);
        }}
        options={CHOICES.map((choice) => ({
          value: choice,
          label:
            choice !== 'money' && dirty.includes(choice)
              ? `${nameOf(choice)}, ${copy.unsaved.toLowerCase()}`
              : nameOf(choice),
        }))}
      />
      <div className="grid gap-x-8 @3xl:grid-cols-[17rem_minmax(0,1fr)]">
        <ul aria-label={copy.pick} className="m-0 hidden list-none flex-col gap-1 p-0 @3xl:flex">
          {CHOICES.map((choice) => {
            const note =
              choice === 'money' ? money.hint : dirty.includes(choice) ? copy.unsaved : null;
            return (
              <li key={choice}>
                <button
                  type="button"
                  aria-pressed={chosen === choice}
                  onClick={() => {
                    setChosen(choice);
                  }}
                  className={cn(
                    'flex min-h-touch w-full flex-col justify-center rounded-md px-3 py-1.5 text-left text-sm font-semibold press',
                    chosen === choice ? 'bg-primary-soft text-heading' : 'text-fg hover:bg-muted',
                  )}
                >
                  {nameOf(choice)}
                  {note ? (
                    <span
                      className={cn(
                        'text-xs font-normal',
                        choice === 'money' ? 'text-fg-muted' : 'text-warning',
                      )}
                    >
                      {note}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="@container min-w-0">
          {RULE_KEYS.map((key) => (
            <section key={key} aria-label={ruleText(key).title} hidden={chosen !== key}>
              <RuleForm
                ruleKey={key}
                stored={values[key]}
                writable={writable}
                save={api.updateSetting}
                onUnavailable={onUnavailable}
                onDirty={(now) => {
                  setDirty((before) =>
                    before.includes(key) === now
                      ? before
                      : now
                        ? [...before, key]
                        : before.filter((item) => item !== key),
                  );
                }}
              />
            </section>
          ))}
          <section aria-label={money.title} hidden={chosen !== 'money'}>
            <MoneyRules values={values} />
          </section>
        </div>
      </div>
    </div>
  );
}

function RuleForm({
  ruleKey,
  stored,
  writable,
  save,
  onUnavailable,
  onDirty,
}: {
  ruleKey: RuleKey;
  stored: unknown;
  writable: boolean;
  save: AdminSettingsApi['updateSetting'];
  onUnavailable: () => void;
  /** Avisa a la lista si aquí hay algo sin guardar */
  onDirty: (dirty: boolean) => void;
}) {
  const text = ruleText(ruleKey);
  // Lo que regresó la última escritura manda sobre lo leído al abrir
  const [saved, setSaved] = useState<unknown>(stored);
  const values = currentValues(ruleKey, saved);
  const [draft, setDraft] = useState<RuleDraft>(() => draftOf(values));
  const [showErrors, setShowErrors] = useState(false);
  const [asking, setAsking] = useState<RulePatch | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { note, setNote } = useActionNote();
  const check = checkDraft(ruleKey, values, draft);
  const changed = Object.keys(check.patch).length > 0;
  // Algo se tecleó, sirva o no. Con eso ya se puede pedir Guardar, que es donde sale lo que haya que corregir
  const dirty = changed || Object.keys(check.errors).length > 0;
  const tellDirty = useEffectEvent(onDirty);
  useEffect(() => {
    tellDirty(dirty);
  }, [dirty]);
  // La devolución lleva además su zona horaria y sus formas de pago. Sin su fila no hay política que cambiar
  const missing = ruleKey === 'course_refunds' && (saved === null || saved === undefined);
  const locked = !writable || missing || busy || asking !== null;
  // Una regla que manda correos a alumnos. Prenderla, o ampliar a quién le llega estando prendida, se confirma aparte
  const mailing = EMAIL_SENDING_RULES[ruleKey];
  const sendsEmails = (patch: RulePatch): boolean => {
    if (!mailing) return false;
    const on = (patch[mailing.switch] ?? values[mailing.switch]) === true;
    return (
      on && (patch[mailing.switch] === true || mailing.widen.some((name) => patch[name] === true))
    );
  };
  // El respaldo con YouTube. Prenderlo protege menos el video y también se confirma aparte. Apagarlo regresa a Bunny
  const videoFallback = ruleKey === VIDEO_FALLBACK_RULE.key;
  const forcesYoutube = (patch: RulePatch): boolean =>
    videoFallback && patch[VIDEO_FALLBACK_RULE.switch] === true;
  // La confirmación fuerte que toca, si alguna
  const strong =
    asking === null
      ? null
      : sendsEmails(asking)
        ? copy.emailsConfirm
        : forcesYoutube(asking)
          ? copy.videoConfirm
          : null;

  const confirm = async (patch: RulePatch) => {
    setBusy(true);
    setError(null);
    const result = await save(ruleKey, patch);
    setBusy(false);
    if (result.ok) {
      setSaved(result.value);
      setDraft(draftOf(currentValues(ruleKey, result.value)));
      setAsking(null);
      setShowErrors(false);
      setNote({ kind: 'ok', text: copy.saved(text.title) });
      return;
    }
    if (result.reason === 'unavailable') {
      setAsking(null);
      onUnavailable();
      return;
    }
    setError(failureText(result));
  };

  return (
    <form
      noValidate
      className="flex max-w-3xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        // Los botones de la confirmación viven dentro del formulario y también lo envían. Con la confirmación abierta
        // ese envío no cuenta, o Cancelar la volvería a abrir
        if (asking !== null) return;
        setNote(null);
        if (Object.keys(check.errors).length > 0) {
          setShowErrors(true);
          return;
        }
        if (changed) setAsking(check.patch);
      }}
    >
      <div>
        <h3 className="m-0 text-lg font-bold text-fg">{text.title}</h3>
        <p className="m-0 text-sm text-fg-muted">{text.hint}</p>
      </div>
      {missing ? (
        <p role="status" className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
          {copy.refundsMissing}
        </p>
      ) : null}
      {ruleKey === 'course_refunds' && !missing ? (
        <p className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
          {copy.refundsLegal}
        </p>
      ) : null}
      {mailing ? (
        <p className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">{copy.emailsNote}</p>
      ) : null}
      {videoFallback ? (
        <p className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">{copy.videoNote}</p>
      ) : null}
      <div className="grid gap-x-6 gap-y-4 @xl:grid-cols-2">
        {Object.entries(ruleFields(ruleKey)).map(([name, field]) => {
          const label = text.fields[name]?.label ?? name;
          const hint = text.fields[name]?.hint ?? '';
          if (field.type === 'boolean') {
            return (
              <CheckboxField
                key={name}
                label={label}
                hint={hint}
                className="@xl:col-span-2"
                checked={draft[name] === true}
                disabled={locked}
                onChange={(event) => {
                  setDraft({ ...draft, [name]: event.currentTarget.checked });
                }}
              />
            );
          }
          const value = draft[name];
          return (
            <TextField
              key={name}
              label={label}
              hint={`${hint} ${copy.range(field.min, field.max)}`.trim()}
              error={showErrors ? (check.errors[name] ?? null) : null}
              inputMode="numeric"
              autoComplete="off"
              value={typeof value === 'string' ? value : ''}
              disabled={locked}
              onChange={(event) => {
                setDraft({ ...draft, [name]: event.currentTarget.value });
              }}
            />
          );
        })}
      </div>
      <ActionNote note={note} />
      {asking ? (
        <ConfirmPanel
          title={strong?.title ?? copy.confirmTitle(text.title)}
          body={strong?.body ?? copy.confirmBody}
          confirmLabel={strong?.confirm ?? copy.confirm}
          tone={strong ? 'danger' : 'primary'}
          busy={busy}
          error={error}
          onConfirm={() => {
            void confirm(asking);
          }}
          onCancel={() => {
            setAsking(null);
            setError(null);
          }}
        >
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm">
            {describePatch(ruleKey, values, asking).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {strong ? (
            <p className="m-0 rounded-lg bg-warning-soft p-3 text-sm text-warning">
              {strong.warning}
            </p>
          ) : null}
        </ConfirmPanel>
      ) : null}
      {writable && !missing && asking === null ? (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={!dirty || busy}>
            {copy.save}
          </Button>
          {dirty ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                setDraft(draftOf(values));
                setShowErrors(false);
              }}
            >
              {copy.discard}
            </Button>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}

/** Las reglas que mueven dinero. Solo se leen. Se cambian con Ricardo */
function MoneyRules({ values }: { values: SettingValues }) {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <h3 className="m-0 text-lg font-bold text-fg">{money.title}</h3>
      <p className="m-0 rounded-lg bg-muted p-3 text-sm">{money.note}</p>
      {MONEY_SETTING_KEYS.map((key) => {
        const value = values[key];
        const fields =
          typeof value === 'object' && value !== null && !Array.isArray(value)
            ? Object.entries(value as Record<string, unknown>)
            : null;
        return (
          <section
            key={key}
            aria-labelledby={`dinero-${key}`}
            className="flex flex-col gap-1 border-t border-line pt-3"
          >
            <h4 id={`dinero-${key}`} className="text-sm font-bold">
              {money.items[key]}
            </h4>
            {value === null || value === undefined ? (
              <p className="m-0 text-sm text-fg-muted">{money.empty}</p>
            ) : fields === null ? (
              <p className="m-0 text-sm break-all">{showSettingValue(value)}</p>
            ) : (
              <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                {fields.map(([name, fieldValue]) => (
                  <div key={name} className="contents">
                    <dt className="text-fg-muted">{moneyFields[name] ?? name}</dt>
                    <dd className="m-0 font-semibold break-all">{showSettingValue(fieldValue)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        );
      })}
    </div>
  );
}
