// Aviso para todos, la segunda pestaña de Por revisar. El texto, el tono y si está prendido de la franja que sale arriba de
// toda la app (migración 20270122000005_opening_tools.sql). Como invitar por correo, va al momento y no espera a Guardar
// cambios, porque es una acción con su propia confirmación. Prenderlo o cambiar lo que ya se ve pide confirmar. La vista
// previa usa la misma franja que verán los demás. Mientras el servidor no tenga la función, dice que llega con la
// próxima actualización
import { useId, useState } from 'react';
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
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { TextAreaField } from '@/ui/components/field';
import { SegmentedControl } from '@/ui/components/segmented';
import { Switch } from '@/ui/components/switch';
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

export function SiteNoticeCard({
  api = openingToolsApi,
  heading = copy.title,
}: {
  api?: OpeningToolsApi;
  /** Otro título cuando quien la monta ya dice Aviso para todos */
  heading?: string;
}) {
  const { state, reload } = useOpeningLoad(() => api.readNotice(), 'aviso');
  // Lo último que se guardó desde aquí, o lo que se leyó al abrir
  const [latest, setLatest] = useState<SavedNotice | null>(null);
  const saved = latest ?? (state.status === 'ready' ? state.value : null);
  // Mientras Ajustes conserve su copia puede haber dos en la misma página
  const titleId = useId();
  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-4">
      <CardHeader className="mb-0">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <CardTitle id={titleId}>{heading}</CardTitle>
          {saved ? (
            <Badge
              variant={saved.enabled ? 'success' : 'neutral'}
              dot
              className="whitespace-normal"
            >
              {saved.enabled ? copy.stateOn : copy.stateOff}
            </Badge>
          ) : null}
        </div>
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
      {saved ? <NoticeForm api={api} saved={saved} onSaved={setLatest} /> : null}
    </Card>
  );
}

function NoticeForm({
  api,
  saved,
  onSaved,
}: {
  api: OpeningToolsApi;
  saved: SavedNotice;
  onSaved: (notice: SavedNotice) => void;
}) {
  const switchId = useId();
  const [draft, setDraft] = useState<NoticeInput>({
    text: saved.text,
    enabled: saved.enabled,
    tone: saved.tone,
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
    onSaved({ ...result.value, updatedAt: new Date().toISOString() });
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
    <div className="@container">
      <div className="grid items-start gap-6 @3xl:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-3 @3xl:col-span-7">
          <TextAreaField
            className="[&_label]:text-sm"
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
          {/* El tono y el interruptor caben en el mismo renglón, cada uno junto a su nombre */}
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
            <div className="flex items-center gap-3">
              <span aria-hidden className="text-sm font-semibold text-fg">
                {copy.toneLabel}
              </span>
              <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
                <SegmentedControl
                  label={copy.toneLabel}
                  value={draft.tone}
                  options={TONES.map((value) => ({ value, label: copy.tones[value] }))}
                  onChange={(tone) => {
                    edit({ tone });
                  }}
                />
              </fieldset>
            </div>
            <div className="flex min-h-touch items-center gap-3">
              <span id={switchId} className="text-sm font-semibold text-fg">
                {copy.enabledLabel}
              </span>
              <Switch
                labelledBy={switchId}
                checked={draft.enabled}
                disabled={busy}
                onChange={(enabled) => {
                  edit({ enabled });
                }}
              />
            </div>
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
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button disabled={busy || !changed} onClick={submit}>
                {busy ? copy.saving : copy.save}
              </Button>
              {saved.updatedAt ? (
                <span className="text-sm text-fg-muted">
                  {copy.savedAt(showDate(saved.updatedAt))}
                </span>
              ) : null}
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-2 @3xl:col-span-5 @3xl:self-stretch @3xl:border-l @3xl:border-line @3xl:pl-6">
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
      </div>
    </div>
  );
}
