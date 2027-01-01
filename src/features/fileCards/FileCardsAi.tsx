// El camino con IA de Tarjetas desde tus archivos. Reutiliza el flujo de tarjetas con IA desde un texto del alumno
// (D-085, opción B, aiCards.ts y ai/flashcards.ts). A la IA solo viaja el texto de los pasajes elegidos, sin datos
// personales (scrubPersonalData) y con el ID seudónimo del alumno. Lo que no pasa el validador de cita literal nunca
// se muestra. Cada propuesta llega en borrador con su cita y la etiqueta de generada por IA, y el alumno la aprueba, la
// edita o la descarta, una por una o todas. Sin el alcance ai se ve el candado con la invitación a los planes. Si la
// IA no está, se dice con calma y el camino a mano sigue igual
import { Check, Lock, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { AiAccessNotice } from '@/ai/AiAccessNotice';
import {
  generateFlashcards,
  generatorFor,
  type FlashcardProposal,
  type GenerationResult,
} from '@/ai/flashcards';
import { PLANS } from '@/config/billing';
import { useDataApi } from '@/data/context';
import { useLiveData } from '@/data/hooks';
import {
  discardProposal,
  GenerationLimitError,
  generationsLeft,
  recordGeneration,
  saveProposals,
} from '@/data/usecases/aiCards';
import { AI_SCOPE_QUOTA_PLAN, fileDeck } from '@/data/usecases/fileCards';
import { checkCard } from '@/engines/cardGen';
import { aiTextOf, type Passage } from '@/engines/filePassages';
import { contentLaneText } from '@/i18n/lanes/content';
import { fileCardsLaneText } from '@/i18n/lanes/fileCards';
import { Badge } from '@/ui/components/badge';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { TextAreaField } from '@/ui/components/field';
import type { ReadySession } from '../shared/RequireSession';
import { cardsFailureText, logFailedGeneration, useCardsAi } from '../shared/useCardsAi';
import type { LoadToolsAccess } from '../shared/useToolsAccess';
import { useAiScope } from './useAiScope';

const text = fileCardsLaneText.ai;

/** Texto mínimo para pedir propuestas, el mismo de Mazos */
const MIN_AI_CHARS = 80;

/** La lista de pasajes manda aquí el foco con su enlace a la IA */
export const AI_TITLE_ID = 'ia-archivos-titulo';

interface Props {
  session: ReadySession;
  passages: readonly Passage[];
  chosen: ReadonlySet<string>;
  deckName: string;
  sourceTitle: string;
  loadAccess?: LoadToolsAccess;
}

export function FileCardsAi(props: Props) {
  const { scope, retry } = useAiScope(props.loadAccess);
  return (
    <Card aria-labelledby={AI_TITLE_ID} className="flex flex-col gap-3">
      <CardHeader>
        <CardTitle id={AI_TITLE_ID} tabIndex={-1} className="flex items-center gap-2">
          <Sparkles aria-hidden className="size-5 text-fg-muted" />
          {text.title}
        </CardTitle>
        <CardDescription>{text.intro}</CardDescription>
      </CardHeader>
      {scope === 'checking' ? (
        <p role="status" className="text-sm text-fg-muted">
          {text.checking}
        </p>
      ) : scope === 'failed' ? (
        <div className="flex flex-col gap-2">
          <p role="status" className="text-sm">
            {text.checkFailed}
          </p>
          <Button
            size="sm"
            variant="secondary"
            className="self-start pointer-coarse:min-h-touch"
            onClick={retry}
          >
            {text.retry}
          </Button>
        </div>
      ) : scope === 'closed' ? (
        <AiLocked />
      ) : (
        <Proposer {...props} />
      )}
    </Card>
  );
}

/** El candado de la IA, con la misma forma que el de las herramientas (ToolsLocked), y la invitación a los planes */
function AiLocked() {
  const copy = text.locked;
  return (
    <section aria-labelledby={copy.id} className="flex flex-col gap-3 border-t border-line pt-4">
      <h3 id={copy.id} className="flex items-center gap-3 font-bold">
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-heading">
          <Lock aria-hidden className="size-5" />
        </span>
        {copy.title}
      </h3>
      <p className="text-sm text-fg-muted">{copy.intro}</p>
      <ul className="flex flex-col gap-1.5 text-sm">
        {copy.points.map((point) => (
          <li key={point} className="flex items-start gap-2">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-muted" />
            <span>{point}</span>
          </li>
        ))}
      </ul>
      <Button asChild className="self-start">
        <Link to={contentLaneText.paths.store}>{copy.cta}</Link>
      </Button>
      <p className="text-sm text-fg-muted">{copy.kept}</p>
    </section>
  );
}

type ItemState = 'pending' | 'saving' | 'approved' | 'discarded';

interface Item {
  proposal: FlashcardProposal;
  state: ItemState;
  failed: boolean;
}

type Step =
  | { name: 'idle' }
  | { name: 'proposing' }
  | { name: 'review'; result: GenerationResult; artifactId: string; items: Item[] };

function Proposer({ session, passages, chosen, deckName, sourceTitle }: Props) {
  const api = useDataApi();
  const { status, access, offered, canGenerate } = useCardsAi(session);
  const [step, setStep] = useState<Step>({ name: 'idle' });
  const [problem, setProblem] = useState<string | null>(null);
  const [cutNotice, setCutNotice] = useState<string | null>(null);
  const left = useLiveData(
    () => generationsLeft(api, session.user, AI_SCOPE_QUOTA_PLAN),
    [api.repos, session.user],
  );
  const perDay = PLANS[AI_SCOPE_QUOTA_PLAN].aiCardsPerDay;
  const simulated = status.kind !== 'real';

  if (!offered) {
    return (
      <div className="flex flex-col gap-1">
        <AiAccessNotice access={access} />
        <p role="status" className="text-sm text-fg-muted">
          {text.unavailable}
        </p>
      </div>
    );
  }

  const propose = async () => {
    setProblem(null);
    setCutNotice(null);
    const picked = aiTextOf(passages, chosen);
    if (picked.used === 0) {
      setProblem(text.chooseFirst);
      return;
    }
    if (picked.text.trim().length < MIN_AI_CHARS) {
      setProblem(text.tooShort);
      return;
    }
    if (picked.cut) setCutNotice(text.cut(picked.used));
    setStep({ name: 'proposing' });
    try {
      const notes = await api.repos.notes.list();
      const result = await generateFlashcards({
        text: picked.text,
        names: [session.user.alias],
        existing: notes.map((note) =>
          note.kind === 'cloze'
            ? { id: note.id, kind: 'cloze' as const, text: note.text }
            : { id: note.id, kind: note.kind, front: note.front },
        ),
        // Al proxy solo viaja el ID seudónimo del alumno y el texto ya sin datos personales
        generator: generatorFor(status, {
          studentRef: session.user.id,
          names: [session.user.alias],
        }),
      });
      const recorded = await recordGeneration(
        api,
        session.user,
        AI_SCOPE_QUOTA_PLAN,
        result,
        sourceTitle,
      );
      setStep({
        name: 'review',
        result,
        artifactId: recorded.artifactId,
        items: result.proposals.map((proposal) => ({ proposal, state: 'pending', failed: false })),
      });
    } catch (error) {
      await logFailedGeneration(api, session.user, error);
      setProblem(
        error instanceof GenerationLimitError
          ? text.left(0, perDay)
          : cardsFailureText(error, text.failed),
      );
      setStep({ name: 'idle' });
    }
  };

  const update = (ids: ReadonlySet<string>, patch: Partial<Item>) => {
    setStep((current) =>
      current.name === 'review'
        ? {
            ...current,
            items: current.items.map((item) =>
              ids.has(item.proposal.id) ? { ...item, ...patch } : item,
            ),
          }
        : current,
    );
  };

  const edit = (id: string, change: Partial<Pick<FlashcardProposal, 'front' | 'back'>>) => {
    setStep((current) =>
      current.name === 'review'
        ? {
            ...current,
            items: current.items.map((item) =>
              item.proposal.id === id
                ? { ...item, proposal: { ...item.proposal, ...change } }
                : item,
            ),
          }
        : current,
    );
  };

  const approve = async (items: readonly Item[]) => {
    if (step.name !== 'review' || items.length === 0) return;
    setProblem(null);
    if (deckName.trim() === '') {
      setProblem(fileCardsLaneText.deck.required);
      return;
    }
    const ids = new Set(items.map((item) => item.proposal.id));
    update(ids, { state: 'saving', failed: false });
    try {
      const deck = await fileDeck(api, session.user, deckName);
      await saveProposals(api, session.user, {
        proposals: items.map((item) => item.proposal),
        sourceTitle,
        artifactId: step.artifactId,
        simulated: step.result.mode !== 'real',
        deckId: deck.id,
      });
      update(ids, { state: 'approved' });
    } catch {
      update(ids, { state: 'pending', failed: true });
    }
  };

  const discard = async (items: readonly Item[]) => {
    if (step.name !== 'review') return;
    let pending = step.items.filter((item) => item.state === 'pending').length;
    for (const item of items) {
      pending -= 1;
      update(new Set([item.proposal.id]), { state: 'discarded', failed: false });
      await discardProposal(api, session.user, { artifactId: step.artifactId, pending });
    }
  };

  const busy = step.name === 'proposing';

  return (
    <div className="flex flex-col gap-3">
      {simulated ? (
        <Badge variant="simulated" className="self-start">
          {text.simulated}
        </Badge>
      ) : null}
      <AiAccessNotice access={access} />
      {left !== undefined ? (
        <p role="status" className="text-sm font-medium">
          {text.left(left, perDay)}
        </p>
      ) : null}
      {step.name === 'review' ? (
        <Review
          step={step}
          onApprove={(items) => {
            void approve(items);
          }}
          onDiscard={(items) => {
            void discard(items);
          }}
          onEdit={edit}
          onAgain={() => {
            setStep({ name: 'idle' });
          }}
        />
      ) : (
        <Button
          className="self-start"
          disabled={busy || left === 0 || !canGenerate}
          onClick={() => {
            void propose();
          }}
        >
          {busy ? text.proposing : text.propose}
        </Button>
      )}
      {cutNotice ? <p className="text-sm text-fg-muted">{cutNotice}</p> : null}
      {problem ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function Review({
  step,
  onApprove,
  onDiscard,
  onEdit,
  onAgain,
}: {
  step: Extract<Step, { name: 'review' }>;
  onApprove: (items: readonly Item[]) => void;
  onDiscard: (items: readonly Item[]) => void;
  onEdit: (id: string, change: Partial<Pick<FlashcardProposal, 'front' | 'back'>>) => void;
  onAgain: () => void;
}) {
  const copy = text.results;
  const pending = step.items.filter((item) => item.state === 'pending');
  return (
    <section aria-labelledby="propuestas-titulo" className="flex flex-col gap-3">
      <h3 id="propuestas-titulo" className="font-semibold">
        {copy.title}
      </h3>
      <p className="text-sm">
        {copy.summary(step.items.length)}
        {step.items.length > 0 ? `, ${copy.pending(pending.length)}` : ''}
      </p>
      {step.items.length === 0 ? <p className="text-sm">{copy.nothing}</p> : null}
      {pending.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            className="pointer-coarse:min-h-touch"
            onClick={() => {
              onApprove(pending);
            }}
          >
            {copy.approveAll}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="pointer-coarse:min-h-touch"
            onClick={() => {
              onDiscard(pending);
            }}
          >
            {copy.discardAll}
          </Button>
        </div>
      ) : null}
      <ol className="m-0 flex list-none flex-col divide-y divide-line border-y border-line p-0">
        {step.items.map((item, index) => {
          const { proposal } = item;
          const issues = checkCard(
            {
              kind: proposal.kind,
              front: proposal.front,
              back: proposal.back,
              quote: proposal.quote,
            },
            step.result.processedText,
          );
          const open = item.state === 'pending';
          return (
            <li key={proposal.id} className="flex flex-col gap-2 py-4 wrap-anywhere">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="warning">{copy.label}</Badge>
                <Badge variant="info">{copy.kinds[proposal.kind]}</Badge>
                {item.state === 'approved' ? (
                  <Badge variant="success">{copy.approved}</Badge>
                ) : null}
                {item.state === 'discarded' ? <Badge>{copy.discarded}</Badge> : null}
              </div>
              <p className="font-medium">{proposal.front}</p>
              {proposal.back !== '' ? <p>{proposal.back}</p> : null}
              <blockquote className="m-0 text-sm text-fg-muted">
                <span className="block text-xs font-semibold">{copy.quote}</span>
                {proposal.quote}
              </blockquote>
              {proposal.duplicate ? <p className="text-sm text-warning">{copy.duplicate}</p> : null}
              {item.failed ? (
                <p role="alert" className="text-sm text-danger">
                  {copy.saveError}
                </p>
              ) : null}
              {open ? (
                <>
                  <Disclosure title={copy.edit} bodyClassName="gap-2">
                    <TextAreaField
                      label={fileCardsLaneText.manual.front}
                      value={proposal.front}
                      rows={2}
                      onChange={(event) => {
                        onEdit(proposal.id, { front: event.target.value });
                      }}
                    />
                    {proposal.kind === 'basic' || proposal.back !== '' ? (
                      <TextAreaField
                        label={fileCardsLaneText.manual.back}
                        value={proposal.back}
                        rows={2}
                        onChange={(event) => {
                          onEdit(proposal.id, { back: event.target.value });
                        }}
                      />
                    ) : null}
                    {issues.length > 0 ? (
                      <p role="status" className="text-sm text-warning">
                        {copy.editedIssues}
                      </p>
                    ) : null}
                  </Disclosure>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="tint"
                      className="pointer-coarse:min-h-touch"
                      aria-label={copy.approveNumber(index + 1)}
                      onClick={() => {
                        onApprove([item]);
                      }}
                    >
                      {copy.approve}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="pointer-coarse:min-h-touch"
                      aria-label={copy.discardNumber(index + 1)}
                      onClick={() => {
                        onDiscard([item]);
                      }}
                    >
                      {copy.discard}
                    </Button>
                  </div>
                </>
              ) : null}
            </li>
          );
        })}
      </ol>
      <Button
        variant="ghost"
        size="sm"
        className="self-start pointer-coarse:min-h-touch"
        onClick={onAgain}
      >
        {copy.again}
      </Button>
    </section>
  );
}
