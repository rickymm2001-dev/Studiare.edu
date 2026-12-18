// Aviso para todos, una tarjeta de Configuración. El texto, el tono y si está prendido de la franja que sale arriba de
// toda la app (migración 20270122000005_opening_tools.sql). Como invitar por correo, va al momento y no espera a Guardar
// cambios, porque es una acción con su propia confirmación. Prenderlo o cambiar lo que ya se ve pide confirmar. La vista
// previa usa la misma franja que verán los demás. Mientras el servidor no tenga la función, dice que llega con la
// próxima actualización
import { useState } from 'react';
import {
  NOTICE_MAX_LENGTH,
  openingToolsApi,
  type NoticeInput,
  type OpeningResult,
  type OpeningToolsApi,
  type SavedNotice,
} from '@/data/admin/openingTools';
import type { SiteNoticeTone } from '@/data/siteNotice';
import { SiteNoticeStrip } from '@/features/shared/siteNotice/SiteNoticeStrip';
import { openingToolsText } from '@/i18n/lanes/openingTools';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { CheckboxField, SelectField, TextAreaField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { askSecondFactor } from '../../physician/secondFactor';
import { ActionNote, ConfirmPanel } from '../CourseAdminShared';
import { showDate } from '../courseAdminDates';
import { useOpeningLoad } from '../people/useOpeningLoad';

const text = openingToolsText;
const copy = text.notice;

const TONES: readonly SiteNoticeTone[] = ['notice', 'urgent'];

/** El texto como lo guarda la base, con los espacios juntos */
const clean = (value: string) => value.replace(/\s+/g, ' ').trim();

function failureNote(result: Extract<OpeningResult<unknown>, { ok: false }>): string {
  if (result.reason === 'unavailable') return text.unavailable;
  if (result.reason === 'forbidden') return text.forbidden;
  if (result.reason === 'invalid') {
    return (result.hint ? copy.invalid[result.hint] : undefined) ?? copy.invalidOther;
  }
  return text.failed;
}

export function SiteNoticeCard({ api = openingToolsApi }: { api?: OpeningToolsApi }) {
  const { state, reload } = useOpeningLoad(() => api.readNotice(), 'aviso');
  return (
    <Card aria-labelledby="aviso-general-titulo" className="flex flex-col gap-4">
      <CardHeader>
        <CardTitle id="aviso-general-titulo">{copy.title}</CardTitle>
        <CardDescription>{copy.hint}</CardDescription>
      </CardHeader>
      {state.status === 'loading' ? <LoadingState label={copy.loading} /> : null}
      {state.status === 'failed' ? (
        state.reason === 'unavailable' ? (
          <p className="m-0 text-sm">{text.unavailable}</p>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger">
              {state.reason === 'forbidden' ? text.forbidden : text.failed}
            </p>
            <Button variant="secondary" size="sm" onClick={reload}>
              {text.retry}
            </Button>
          </div>
        )
      ) : null}
      {state.status === 'ready' ? <NoticeForm api={api} loaded={state.value} /> : null}
    </Card>
  );
}

function NoticeForm({ api, loaded }: { api: OpeningToolsApi; loaded: SavedNotice }) {
  const [saved, setSaved] = useState<SavedNotice>(loaded);
  const [draft, setDraft] = useState<NoticeInput>({
    text: loaded.text,
    enabled: loaded.enabled,
    tone: loaded.tone,
  });
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const cleaned = clean(draft.text);
  const changed =
    cleaned !== saved.text || draft.enabled !== saved.enabled || draft.tone !== saved.tone;
  const left = NOTICE_MAX_LENGTH - draft.text.length;

  const edit = (patch: Partial<NoticeInput>) => {
    setNote(null);
    setError(null);
    setConfirming(false);
    setDraft((current) => ({ ...current, ...patch }));
  };

  const save = async () => {
    setBusy(true);
    const input: NoticeInput = { ...draft, text: cleaned };
    const result = await api.saveNotice(input);
    setBusy(false);
    setConfirming(false);
    if (!result.ok) {
      if (result.reason === 'forbidden') askSecondFactor();
      setNote({ kind: 'error', text: failureNote(result) });
      return;
    }
    setSaved({ ...result.value, updatedAt: new Date().toISOString() });
    setDraft({ text: result.value.text, enabled: result.value.enabled, tone: result.value.tone });
    setNote({ kind: 'ok', text: result.value.enabled ? copy.savedOn : copy.savedOff });
  };

  const submit = () => {
    setNote(null);
    if (draft.enabled && cleaned === '') {
      setError(copy.textNeeded);
      return;
    }
    // Lo que todos van a ver pide confirmar. Apagarlo o guardar un borrador apagado no
    if (draft.enabled) setConfirming(true);
    else void save();
  };

  return (
    <>
      <p className="m-0 text-sm font-semibold">
        {saved.enabled ? copy.stateOn : copy.stateOff}
        {saved.updatedAt ? (
          <span className="font-normal text-fg-muted">
            {' '}
            {copy.savedAt(showDate(saved.updatedAt))}
          </span>
        ) : null}
      </p>
      <TextAreaField
        label={copy.textLabel}
        hint={copy.textHint(Math.max(0, left))}
        error={error}
        rows={3}
        maxLength={NOTICE_MAX_LENGTH}
        value={draft.text}
        disabled={busy}
        onChange={(event) => {
          edit({ text: event.target.value });
        }}
      />
      <SelectField
        label={copy.toneLabel}
        value={draft.tone}
        disabled={busy}
        options={TONES.map((value) => ({ value, label: copy.tones[value] }))}
        onChange={(event) => {
          edit({ tone: TONES.find((value) => value === event.target.value) ?? 'notice' });
        }}
      />
      <CheckboxField
        label={copy.enabledLabel}
        checked={draft.enabled}
        disabled={busy}
        onChange={(event) => {
          edit({ enabled: event.target.checked });
        }}
      />
      <div className="flex flex-col gap-1">
        <p className="m-0 text-sm font-semibold">{copy.previewLabel}</p>
        {cleaned === '' ? (
          <p className="m-0 text-sm text-fg-muted">{copy.previewEmpty}</p>
        ) : (
          <SiteNoticeStrip
            live={false}
            text={cleaned}
            tone={draft.tone}
            className="rounded-md border border-line"
          />
        )}
      </div>
      <ActionNote note={note} />
      {confirming ? (
        <ConfirmPanel
          tone="primary"
          title={copy.confirmTitle}
          body={copy.confirmBody}
          confirmLabel={busy ? copy.saving : copy.confirm}
          busy={busy}
          onConfirm={() => void save()}
          onCancel={() => {
            setConfirming(false);
          }}
        />
      ) : (
        <div>
          <Button variant="secondary" disabled={busy || !changed} onClick={submit}>
            {busy ? copy.saving : copy.save}
          </Button>
        </div>
      )}
    </>
  );
}
