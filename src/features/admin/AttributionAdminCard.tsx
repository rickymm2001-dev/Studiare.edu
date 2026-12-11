// Atribución y promotores en Admin (E1). Lista de promotores con sus tasas, la atribución de cada alumno con su promotor
// raíz, y el alta y la baja de promotores. Todo sale de funciones de la base que revisan is_admin. Las tasas viven en la
// fila del promotor: aquí solo se muestran, y si el admin no escribe ninguna la base usa las suyas. Dar de baja es marcar
import { useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';
import { isPregradoBuild } from '@/config/audience';
import { peopleLaneText } from '@/i18n/lanes/people';
import { useCloud } from '@/app/cloudState';
import {
  listAttribution,
  listPromoters,
  revokePromoter,
  setPromoter,
  type AttributionFailure,
} from '@/data/attribution/attribution';
import { listCloudUsers, type CloudUser } from '@/data/cloud/adminUsers';
import { loadCloud } from '@/data/cloud/client';
import { referralsLaneText } from '@/i18n/lanes/referrals';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { TextField } from '@/ui/components/field';
import { LoadingState } from '@/ui/states/states';
import { ConfirmPanel } from './CourseAdminShared';
import { showDay } from './courseAdminDates';
import { useAdminQuery } from './useAdminQuery';

const text = referralsLaneText.admin;

// Con el mes escrito y el año, igual que las demás tablas del panel, y en la hora de Mérida
const day = showDay;

/** El texto de una tasa del formulario. Vacío es sin tasa, y lo demás debe ser un número */
function readRate(value: string): number | null | 'bad' {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const number = Number(trimmed.replace(',', '.'));
  return Number.isFinite(number) ? number : 'bad';
}

interface RateCheck {
  direct: number | null;
  second: number | null;
  directError: string | null;
  secondError: string | null;
}

/**
 * Las mismas reglas que admin_set_promoter. Directo de 0 a 30, segundo nivel de 0 a 20 y el segundo no mayor que
 * el directo. Sin tasa se deja a la base, que usa la de la fila o la que trae por defecto
 */
function checkRates(direct: string, second: string): RateCheck {
  const directRate = readRate(direct);
  const secondRate = readRate(second);
  const form = text.form;
  let directError: string | null = null;
  let secondError: string | null = null;
  if (directRate === 'bad') directError = form.rateNumber;
  else if (directRate !== null && (directRate < 0 || directRate > 30)) {
    directError = form.directRange;
  }
  if (secondRate === 'bad') secondError = form.rateNumber;
  else if (secondRate !== null && (secondRate < 0 || secondRate > 20)) {
    secondError = form.secondRange;
  } else if (
    secondRate !== null &&
    typeof directRate === 'number' &&
    directError === null &&
    secondRate > directRate
  ) {
    secondError = form.secondAboveDirect;
  }
  return {
    direct: typeof directRate === 'number' ? directRate : null,
    second: typeof secondRate === 'number' ? secondRate : null,
    directError,
    secondError,
  };
}

const whoIs = (user: CloudUser): string =>
  user.email ? `${user.alias} (${user.email})` : user.alias;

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
  const cloudState = useCloud((store) => store.state);
  const callerId = cloudState.status === 'linked' ? cloudState.identity.authId : null;
  const [email, setEmail] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState('');
  const [found, setFound] = useState<CloudUser[] | null>(null);
  const [picked, setPicked] = useState<CloudUser | null>(null);
  const [direct, setDirect] = useState('');
  const [second, setSecond] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const rates = checkRates(direct, second);
  const isSelf = picked !== null && picked.id === callerId;
  const canSubmit =
    picked !== null && !isSelf && rates.directError === null && rates.secondError === null && !busy;

  const refresh = () => {
    promoters.reload();
    attribution.reload();
  };

  const search = async (event: SyntheticEvent) => {
    event.preventDefault();
    setMessage('');
    setPicked(null);
    setFound(null);
    if (email.trim() === '') {
      setSearchMessage(text.form.emptyEmail);
      return;
    }
    setSearchMessage('');
    setSearching(true);
    const cloud = await loadCloud();
    const result = cloud
      ? await listCloudUsers(cloud, { query: email, role: null, page: 0 })
      : null;
    setSearching(false);
    if (!result?.ok) {
      setSearchMessage(text.form.searchFailed);
      return;
    }
    setFound(result.users);
    if (result.users.length === 0) setSearchMessage(text.form.noResults);
    else if (result.total > result.users.length) setSearchMessage(text.form.moreResults);
  };

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setMessage('');
    if (!canSubmit) return;
    setBusy(true);
    const cloud = await loadCloud();
    const result = cloud
      ? await setPromoter(cloud, {
          userId: picked.id,
          directPct: rates.direct,
          secondPct: rates.second,
          note: note.trim() === '' ? null : note.trim(),
        })
      : null;
    setBusy(false);
    if (result?.ok) {
      setMessage(text.form.saved);
      setEmail('');
      setFound(null);
      setPicked(null);
      setSearchMessage('');
      setDirect('');
      setSecond('');
      setNote('');
      refresh();
    } else if (result?.reason === 'not_admin') {
      setMessage(text.form.forbidden);
    } else if (result?.reason === 'invalid') {
      setMessage(text.form.badRates);
    } else {
      setMessage(text.form.failed);
    }
  };

  // La baja pide confirmar y un motivo, que queda en el registro del promotor
  const [revoking, setRevoking] = useState<{ userId: string; name: string } | null>(null);
  const [revokeNote, setRevokeNote] = useState('');
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const revoke = async () => {
    if (!revoking) return;
    const reason = revokeNote.trim();
    if (reason.length < 3) {
      setRevokeError(text.revokeReasonNeeded);
      return;
    }
    setMessage('');
    setRevokeBusy(true);
    const cloud = await loadCloud();
    const result = cloud ? await revokePromoter(cloud, revoking.userId, reason) : null;
    setRevokeBusy(false);
    if (!result?.ok) {
      setRevokeError(text.form.revokeFailed);
      return;
    }
    setRevoking(null);
    setRevokeNote('');
    setRevokeError(null);
    setMessage(text.form.revoked);
    refresh();
  };

  return (
    <Card aria-labelledby="atribucion-titulo" className="flex flex-col gap-4" lift={false}>
      <CardHeader>
        <CardTitle id="atribucion-titulo">{text.title}</CardTitle>
        <CardDescription>{text.description}</CardDescription>
        {isPregradoBuild() ? (
          <Link
            to={peopleLaneText.path}
            className="w-fit text-sm font-semibold text-primary-ink underline underline-offset-4"
          >
            {peopleLaneText.promoter.editIn}
          </Link>
        ) : null}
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
                  const name = row.alias ?? row.email ?? text.noName;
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
                              setRevoking({ userId: row.userId, name });
                              setRevokeNote('');
                              setRevokeError(null);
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
        {revoking ? (
          <ConfirmPanel
            title={text.revokeTitle}
            body={text.revokeBody(revoking.name)}
            confirmLabel={text.revokeConfirm}
            busy={revokeBusy}
            error={revokeError}
            onConfirm={() => void revoke()}
            onCancel={() => {
              setRevoking(null);
            }}
          >
            <TextField
              label={text.revokeReasonLabel}
              value={revokeNote}
              maxLength={300}
              onChange={(event) => {
                setRevokeNote(event.target.value);
              }}
            />
          </ConfirmPanel>
        ) : null}
      </section>

      <section aria-labelledby="alta-promotor" className="flex flex-col gap-3">
        <h3 id="alta-promotor" className="font-semibold">
          {text.form.title}
        </h3>
        <form
          onSubmit={(event) => void search(event)}
          noValidate
          className="flex flex-col gap-3"
          aria-label={text.form.search}
        >
          <TextField
            label={text.form.emailLabel}
            hint={text.form.emailHelp}
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="secondary" disabled={searching}>
              {searching ? text.form.searching : text.form.search}
            </Button>
            <span role="status" className="text-sm text-fg-muted">
              {searchMessage}
            </span>
          </div>
        </form>
        {found !== null && found.length > 0 ? (
          <ul aria-label={text.form.resultsTitle} className="flex flex-col divide-y divide-line">
            {found.map((user) => (
              <li key={user.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-sm">
                  <span className="font-semibold">{user.alias}</span>
                  {user.email ? <span className="text-fg-muted">{` ${user.email}`}</span> : null}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={text.form.pickLabel(user.alias)}
                  aria-pressed={picked?.id === user.id}
                  onClick={() => {
                    setPicked(user);
                    setMessage('');
                  }}
                >
                  {text.form.pick}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <form
          onSubmit={(event) => void submit(event)}
          className="flex flex-col gap-3"
          aria-labelledby="alta-promotor"
        >
          <p className="text-sm text-fg-muted">
            {picked ? text.form.picked(whoIs(picked)) : text.form.pickFirst}
          </p>
          {isSelf ? (
            <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
              {text.form.self}
            </p>
          ) : null}
          <TextField
            label={text.form.directLabel}
            hint={text.form.rateHelp}
            inputMode="decimal"
            error={rates.directError}
            value={direct}
            onChange={(e) => {
              setDirect(e.target.value);
            }}
          />
          <TextField
            label={text.form.secondLabel}
            inputMode="decimal"
            error={rates.secondError}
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
            <Button type="submit" disabled={!canSubmit}>
              {text.form.submit}
            </Button>
            <span role="status" className="text-sm text-fg-muted">
              {message}
            </span>
          </div>
        </form>
      </section>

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
                      {row.alias ?? row.email ?? text.noName}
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
