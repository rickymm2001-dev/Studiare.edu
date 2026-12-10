// Atribución y promotores en Admin (E1). Lista de promotores con sus tasas, la atribución de cada alumno con su promotor
// raíz, y el alta y la baja de promotores. Todo sale de funciones de la base que revisan is_admin. Las tasas viven en la
// fila del promotor: aquí solo se muestran, y si el admin no escribe ninguna la base usa las suyas. Dar de baja es marcar
import { useState, type SyntheticEvent } from 'react';
import {
  listAttribution,
  listPromoters,
  revokePromoter,
  setPromoter,
  type AttributionFailure,
} from '@/data/attribution/attribution';
import { loadCloud } from '@/data/cloud/client';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { useAdminQuery } from './useAdminQuery';

const text = referralsLaneText.admin;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const day = (iso: string): string => new Date(iso).toLocaleDateString('es-MX');

/** El texto de la tasa del formulario. Vacío es sin tasa, y lo demás debe ser un número de 0 a 100 */
function readRate(value: string): number | null | 'bad' {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const number = Number(trimmed.replace(',', '.'));
  return Number.isFinite(number) && number >= 0 && number <= 100 ? number : 'bad';
}

function Failure({ reason, onRetry }: { reason: AttributionFailure; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
        {text.failed[reason]}
      </p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {text.retry}
      </Button>
    </div>
  );
}

export function AttributionAdminCard() {
  const promoters = useAdminQuery(listPromoters, 'promoters');
  const attribution = useAdminQuery((cloud) => listAttribution(cloud), 'attribution');
  const [userId, setUserId] = useState('');
  const [direct, setDirect] = useState('');
  const [second, setSecond] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    promoters.reload();
    attribution.reload();
  };

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setMessage('');
    const directRate = readRate(direct);
    const secondRate = readRate(second);
    if (!UUID.test(userId.trim())) {
      setMessage(text.form.invalidUser);
      return;
    }
    if (directRate === 'bad' || secondRate === 'bad') {
      setMessage(text.form.failed);
      return;
    }
    setBusy(true);
    const cloud = await loadCloud();
    const result = cloud
      ? await setPromoter(cloud, {
          userId: userId.trim(),
          directPct: directRate,
          secondPct: secondRate,
          note: note.trim() === '' ? null : note.trim(),
        })
      : null;
    setBusy(false);
    if (result?.ok) {
      setMessage(text.form.saved);
      setUserId('');
      setDirect('');
      setSecond('');
      setNote('');
      refresh();
    } else {
      setMessage(text.form.failed);
    }
  };

  const revoke = async (id: string) => {
    setMessage('');
    const cloud = await loadCloud();
    const result = cloud ? await revokePromoter(cloud, id) : null;
    setMessage(result?.ok ? text.form.revoked : text.form.revokeFailed);
    if (result?.ok) refresh();
  };

  return (
    <Card aria-labelledby="atribucion-titulo" className="flex flex-col gap-4" lift={false}>
      <CardHeader>
        <CardTitle id="atribucion-titulo">{text.title}</CardTitle>
        <CardDescription>{text.description}</CardDescription>
      </CardHeader>

      <section aria-labelledby="promotores-titulo" className="flex flex-col gap-2">
        <h3 id="promotores-titulo" className="font-semibold">
          {text.promotersTitle}
        </h3>
        {promoters.state.status === 'loading' ? <LoadingState label={text.loading} /> : null}
        {promoters.state.status === 'failed' ? (
          <Failure reason={promoters.state.reason} onRetry={promoters.reload} />
        ) : null}
        {promoters.state.status === 'ready' && promoters.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{text.promotersEmpty}</p>
        ) : null}
        {promoters.state.status === 'ready' && promoters.state.value.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">{text.promotersTitle}</caption>
              <thead>
                <tr className="border-b border-line-strong text-xs text-fg-muted">
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {text.columns.promoter}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">
                    {text.columns.direct}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">
                    {text.columns.second}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {text.columns.since}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">
                    {text.columns.students}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {text.columns.status}
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    {text.columns.actions}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {promoters.state.value.map((row) => {
                  const name = row.alias ?? row.email ?? row.userId;
                  return (
                    <tr key={row.userId}>
                      <th scope="row" className="py-1.5 pr-3 font-semibold">
                        {name}
                      </th>
                      <td className="py-1.5 pr-3 text-right tabular-nums">
                        {text.pct(row.directPct)}
                      </td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">
                        {text.pct(row.secondPct)}
                      </td>
                      <td className="py-1.5 pr-3">{day(row.since)}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">
                        {row.students.toLocaleString('es-MX')}
                      </td>
                      <td className="py-1.5 pr-3">{row.revokedAt ? text.revoked : text.active}</td>
                      <td className="py-1.5">
                        {row.revokedAt ? null : (
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={text.revokeLabel(name)}
                            onClick={() => {
                              void revoke(row.userId);
                            }}
                          >
                            {text.revoke}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <form
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-3"
        aria-labelledby="alta-promotor"
      >
        <h3 id="alta-promotor" className="font-semibold">
          {text.form.title}
        </h3>
        <TextField
          label={text.form.userLabel}
          hint={text.form.userHelp}
          value={userId}
          onChange={(e) => {
            setUserId(e.target.value);
          }}
        />
        <TextField
          label={text.form.directLabel}
          hint={text.form.rateHelp}
          inputMode="decimal"
          value={direct}
          onChange={(e) => {
            setDirect(e.target.value);
          }}
        />
        <TextField
          label={text.form.secondLabel}
          inputMode="decimal"
          value={second}
          onChange={(e) => {
            setSecond(e.target.value);
          }}
        />
        <TextField
          label={text.form.noteLabel}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>
            {text.form.submit}
          </Button>
          <span role="status" className="text-sm text-fg-muted">
            {message}
          </span>
        </div>
      </form>

      <section aria-labelledby="atribucion-lista" className="flex flex-col gap-2">
        <h3 id="atribucion-lista" className="font-semibold">
          {text.attributionTitle}
        </h3>
        {attribution.state.status === 'loading' ? <LoadingState label={text.loading} /> : null}
        {attribution.state.status === 'failed' ? (
          <Failure reason={attribution.state.reason} onRetry={attribution.reload} />
        ) : null}
        {attribution.state.status === 'ready' && attribution.state.value.length === 0 ? (
          <p className="text-sm text-fg-muted">{text.attributionEmpty}</p>
        ) : null}
        {attribution.state.status === 'ready' && attribution.state.value.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">{text.attributionTitle}</caption>
              <thead>
                <tr className="border-b border-line-strong text-xs text-fg-muted">
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {text.columns.student}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {text.columns.source}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {text.columns.inviter}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {text.columns.root}
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    {text.columns.date}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {attribution.state.value.map((row) => (
                  <tr key={row.userId}>
                    <th scope="row" className="py-1.5 pr-3 font-semibold">
                      {row.alias ?? row.email ?? row.userId}
                    </th>
                    <td className="py-1.5 pr-3">
                      {row.source === 'link'
                        ? text.sourceLink
                        : `${text.sourceAlone}${row.reason ? `, ${text.reasons[row.reason] ?? row.reason}` : ''}`}
                    </td>
                    <td className="py-1.5 pr-3">{row.inviterAlias ?? text.nobody}</td>
                    <td className="py-1.5 pr-3">{row.rootAlias ?? text.none}</td>
                    <td className="py-1.5">{day(row.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </Card>
  );
}
