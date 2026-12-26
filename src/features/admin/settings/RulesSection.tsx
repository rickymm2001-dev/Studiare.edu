// Reglas, la segunda parte de Funciones y reglas. Un formulario por regla, con el rango de cada campo a la vista. Guardar
// pide confirmar con la lista de lo que cambia y pasa por una función de la base que valida otra vez y deja su renglón en
// la bitácora. Las reglas de dinero solo se leen. Si el servidor todavía no tiene la función, todo se ve y nada se cambia
import { useState } from 'react';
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
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { CheckboxField, TextField } from '@/ui/components/field';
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

export function RulesSection({
  api,
  writable,
  onUnavailable,
}: {
  api: Pick<AdminSettingsApi, 'readSettings' | 'updateSetting'>;
  writable: boolean;
  onUnavailable: () => void;
}) {
  const settings = useCourseAdminLoad(() => api.readSettings(ALL_KEYS), 'rules');
  if (settings.state.status === 'loading') return <LoadingState />;
  if (settings.state.status === 'failed') {
    return <FailureNotice failure={settings.state.failure} onRetry={settings.reload} />;
  }
  const values = settings.state.value;
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm text-fg-muted">{copy.intro}</p>
      {RULE_KEYS.map((key) => (
        <Disclosure key={key} title={ruleText(key).title} summary={ruleText(key).hint}>
          <RuleForm
            ruleKey={key}
            stored={values[key]}
            writable={writable}
            save={api.updateSetting}
            onUnavailable={onUnavailable}
          />
        </Disclosure>
      ))}
      <Disclosure title={money.title} summary={money.hint}>
        <MoneyRules values={values} />
      </Disclosure>
    </div>
  );
}

function RuleForm({
  ruleKey,
  stored,
  writable,
  save,
  onUnavailable,
}: {
  ruleKey: RuleKey;
  stored: unknown;
  writable: boolean;
  save: AdminSettingsApi['updateSetting'];
  onUnavailable: () => void;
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
      className="flex flex-col gap-4"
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
      {Object.entries(ruleFields(ruleKey)).map(([name, field]) => {
        const label = text.fields[name]?.label ?? name;
        const hint = text.fields[name]?.hint ?? '';
        if (field.type === 'boolean') {
          return (
            <CheckboxField
              key={name}
              label={label}
              hint={hint}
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
            className="max-w-md"
            value={typeof value === 'string' ? value : ''}
            disabled={locked}
            onChange={(event) => {
              setDraft({ ...draft, [name]: event.currentTarget.value });
            }}
          />
        );
      })}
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
    <div className="flex flex-col gap-4">
      <p className="m-0 rounded-lg bg-muted p-3 text-sm">{money.note}</p>
      {MONEY_SETTING_KEYS.map((key) => {
        const value = values[key];
        const fields =
          typeof value === 'object' && value !== null && !Array.isArray(value)
            ? Object.entries(value as Record<string, unknown>)
            : null;
        return (
          <section key={key} aria-labelledby={`dinero-${key}`} className="flex flex-col gap-1">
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
