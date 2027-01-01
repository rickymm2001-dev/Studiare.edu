// Lo de adentro de Tarjetas desde tus archivos. Primero se elige un archivo o se pega un texto, que se lee aquí mismo
// en el navegador. Luego se ven los pasajes con su origen. De cada pasaje sale una tarjeta a mano con la frase que el
// alumno seleccionó como cita literal, para todos. Y los pasajes marcados van a la IA, solo con el alcance ai
// (FileCardsAi). Todas las tarjetas caen en un mazo propio con el nombre del archivo, que se puede cambiar
import { Check, FileText as FileIcon, FileUp, Lock, TriangleAlert, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useDataApi } from '@/data/context';
import {
  FILE_ACCEPT,
  FILE_TEXT_LIMITS,
  FileTextError,
  pastedText,
  readFileText,
  titleOfFile,
  type FileText,
  type FileTextLimits,
} from '@/data/import/fileText';
import type { PdfDeps } from '@/data/import/pdf';
import { fileDeck, QuoteNotInPassageError, saveQuotedCard } from '@/data/usecases/fileCards';
import {
  buildPassages,
  isQuoteInPassage,
  quoteFromSelection,
  type Passage,
} from '@/engines/filePassages';
import { fileCardsLaneText } from '@/i18n/lanes/fileCards';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { TextAreaField, TextField } from '@/ui/components/field';
import { FileChooser } from '@/ui/components/file-chooser';
import { SkeletonRows } from '@/ui/components/skeleton';
import type { ReadySession } from '../shared/RequireSession';
import type { LoadToolsAccess } from '../shared/useToolsAccess';
import { AI_TITLE_ID, FileCardsAi } from './FileCardsAi';

const text = fileCardsLaneText;

export interface ReadOptions {
  limits?: FileTextLimits;
  pdf?: Partial<PdfDeps>;
}

export interface Material {
  /** Nombre corto, para el mazo */
  title: string;
  /** Lo que se guarda en cada tarjeta como su fuente */
  sourceTitle: string;
  passages: Passage[];
  truncated: boolean;
}

const originOf = (passage: Passage) => text.passages.origin[passage.kind](passage.from, passage.to);

function materialOf(read: FileText, title: string, sourceTitle: string): Material {
  const built = buildPassages(read.units);
  if (built.passages.length === 0) throw new FileTextError('empty');
  return {
    title,
    sourceTitle,
    passages: built.passages,
    truncated: read.truncated || built.truncated,
  };
}

export function FileCardsWorkspace({
  session,
  loadAccess,
  readOptions,
}: {
  session: ReadySession;
  loadAccess?: LoadToolsAccess;
  readOptions?: ReadOptions;
}) {
  const [material, setMaterial] = useState<Material | null>(null);
  const [deckName, setDeckName] = useState('');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const [savedCount, setSavedCount] = useState(0);

  if (!material) {
    return (
      <SourcePicker
        readOptions={readOptions}
        onLoaded={(loaded) => {
          setMaterial(loaded);
          setDeckName(loaded.title);
          setChosen(new Set());
          setSavedCount(0);
        }}
      />
    );
  }

  const toggle = (id: string) => {
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // En pantalla ancha, el material y su mazo van a un lado y se quedan a la vista. En teléfono van primero
  return (
    // Con esta letra las etiquetas de los campos no pasan del título de su tarjeta
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 text-base lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Card
        aria-labelledby="archivo-cargado"
        className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-4 lg:order-2"
      >
        <CardHeader className="mb-0">
          <CardTitle id="archivo-cargado">{text.source.title}</CardTitle>
        </CardHeader>
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-heading">
            <FileIcon aria-hidden className="size-5" />
          </span>
          <CardDescription className="min-w-0 font-semibold wrap-anywhere text-fg">
            {text.source.loaded(material.sourceTitle, material.passages.length)}
          </CardDescription>
        </div>
        {material.truncated ? (
          <p className="text-sm text-warning">{text.source.truncated}</p>
        ) : null}
        <Button
          variant="link"
          size="sm"
          className="self-start px-0 pointer-coarse:min-h-touch"
          onClick={() => {
            setMaterial(null);
          }}
        >
          {text.source.another}
        </Button>
        <TextField
          label={text.deck.label}
          hint={text.deck.hint}
          value={deckName}
          maxLength={120}
          onChange={(event) => {
            setDeckName(event.target.value);
          }}
        />
        {savedCount > 0 ? (
          <p className="text-sm font-semibold text-fg">{text.manual.savedCount(savedCount)}</p>
        ) : null}
        <PrivacyNote />
      </Card>

      <div className="flex min-w-0 flex-col gap-5 lg:order-1">
        <PassageList
          session={session}
          material={material}
          deckName={deckName}
          chosen={chosen}
          onToggle={toggle}
          onAll={(all) => {
            setChosen(all ? new Set(material.passages.map((passage) => passage.id)) : new Set());
          }}
          onSaved={() => {
            setSavedCount((count) => count + 1);
          }}
        />

        <FileCardsAi
          session={session}
          passages={material.passages}
          chosen={chosen}
          deckName={deckName}
          sourceTitle={material.sourceTitle}
          {...(loadAccess ? { loadAccess } : {})}
        />
      </div>
    </div>
  );
}

function PrivacyNote() {
  return (
    <p className="flex items-start gap-2 text-sm text-fg-muted">
      <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{text.source.privacy}</span>
    </p>
  );
}

function SourcePicker({
  readOptions,
  onLoaded,
}: {
  readOptions: ReadOptions | undefined;
  onLoaded: (material: Material) => void;
}) {
  const fileId = useId();
  const [pasted, setPasted] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  // Cada error se dice junto a lo que falló, el del archivo arriba de la zona y el del texto junto a su botón
  const [problem, setProblem] = useState<{ from: 'file' | 'paste'; message: string } | null>(null);

  const fail = (from: 'file' | 'paste', error: unknown) => {
    setProblem({
      from,
      message:
        error instanceof FileTextError
          ? text.source.errors[error.code]
          : text.source.errors.corrupt,
    });
  };

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    setFileName(file.name);
    const limits = readOptions?.limits ?? FILE_TEXT_LIMITS;
    // El tamaño se mira antes de leer el archivo a memoria
    if (file.size > limits.maxBytes) {
      fail('file', new FileTextError('too_large'));
      return;
    }
    setReading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const read = await readFileText({ name: file.name, bytes }, readOptions ?? {});
      onLoaded(materialOf(read, titleOfFile(file.name), file.name));
    } catch (error) {
      fail('file', error);
    } finally {
      setReading(false);
    }
  };

  const takePasted = () => {
    setProblem(null);
    try {
      onLoaded(materialOf(pastedText(pasted), text.source.pastedTitle, text.source.pastedTitle));
    } catch (error) {
      fail('paste', error);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
      {problem?.from === 'file' ? <SourceProblem message={problem.message} /> : null}
      <section aria-labelledby="tu-material" className="flex flex-col gap-5">
        <h2 id="tu-material" className="sr-only">
          {text.source.title}
        </h2>
        <div className="flex flex-col gap-2">
          <label id={`${fileId}-etiqueta`} htmlFor={fileId} className="sr-only">
            {text.source.fileLabel}
          </label>
          <div className="rounded-lg bg-surface">
            <FileChooser
              id={fileId}
              labelledBy={`${fileId}-etiqueta`}
              describedBy={`${fileId}-ayuda`}
              accept={FILE_ACCEPT}
              disabled={reading}
              fileName={fileName}
              chooseText={text.source.chooseFile}
              emptyText={text.source.noFileChosen}
              icon={<Upload aria-hidden />}
              dropText={text.source.dropText}
              zoneIcon={<FileUp />}
              zoneHint={
                <span id={`${fileId}-ayuda`} className="max-w-md text-sm text-fg-muted">
                  {text.source.fileHint}
                </span>
              }
              onChoose={loadFile}
            />
          </div>
          {reading ? (
            <div className="flex flex-col gap-2">
              <p aria-hidden className="text-sm font-semibold">
                {text.source.reading}
              </p>
              <SkeletonRows label={text.source.reading} />
            </div>
          ) : null}
        </div>
        {/* Casi siempre se sube un archivo, así que pegar va plegado */}
        <Disclosure variant="row" title={text.source.pasteOpen} className="text-base">
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              takePasted();
            }}
          >
            <TextAreaField
              label={text.source.pasteLabel}
              hint={text.source.pasteHint}
              value={pasted}
              rows={3}
              onChange={(event) => {
                setPasted(event.target.value);
              }}
            />
            {problem?.from === 'paste' ? <SourceProblem message={problem.message} /> : null}
            <Button
              type="submit"
              size="sm"
              variant="tint"
              className="self-end pointer-coarse:min-h-touch"
              disabled={reading}
            >
              {text.source.usePasted}
            </Button>
          </form>
        </Disclosure>
      </section>
      <PrivacyNote />
    </div>
  );
}

function SourceProblem({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md bg-danger-soft p-3 text-sm font-semibold text-danger"
    >
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function PassageList({
  session,
  material,
  deckName,
  chosen,
  onToggle,
  onAll,
  onSaved,
}: {
  session: ReadySession;
  material: Material;
  deckName: string;
  chosen: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onAll: (all: boolean) => void;
  onSaved: () => void;
}) {
  const all = chosen.size === material.passages.length;
  const [making, setMaking] = useState<{ passageId: string; quote: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // La selección se toma al bajar el puntero, antes de que el clic en el botón la pueda quitar
  const selection = useRef('');
  const takeSelection = () => {
    selection.current =
      typeof window === 'undefined' ? '' : (window.getSelection()?.toString() ?? '');
  };

  return (
    <Card aria-labelledby="pasajes-titulo" className="flex flex-col gap-3">
      <CardHeader className="mb-0">
        <CardTitle id="pasajes-titulo">{text.passages.title}</CardTitle>
        <CardDescription>{text.passages.intro}</CardDescription>
      </CardHeader>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        <span className="mr-auto flex flex-wrap items-center gap-x-3">
          <span className="text-sm font-semibold text-fg-muted">
            {text.passages.chosen(chosen.size)}
          </span>
          {chosen.size > 0 ? (
            // Con un archivo largo la IA queda muy abajo. El foco la trae a la vista
            <Button
              size="sm"
              variant="link"
              className="px-0 pointer-coarse:min-h-touch"
              onClick={() => {
                document.getElementById(AI_TITLE_ID)?.focus();
              }}
            >
              {text.passages.goToAi}
            </Button>
          ) : null}
        </span>
        <Button
          size="sm"
          variant="ghost"
          className="pointer-coarse:min-h-touch"
          onClick={() => {
            onAll(!all);
          }}
        >
          {all ? text.passages.chooseNone : text.passages.chooseAll}
        </Button>
      </div>
      {notice ? (
        <p
          role="status"
          className="rounded-md bg-success-soft p-3 text-sm font-semibold wrap-anywhere text-success"
        >
          {notice}
        </p>
      ) : null}
      <ol className="m-0 flex list-none flex-col divide-y divide-line border-t border-line p-0">
        {material.passages.map((passage) => {
          const origin = originOf(passage);
          return (
            <li key={passage.id} className="flex flex-col gap-2 py-3 last:pb-0">
              <label className="flex min-h-touch cursor-pointer items-center justify-between gap-3">
                <span className="text-sm font-bold text-fg">{origin}</span>
                {/* La casilla del navegador sale café en oscuro, por eso lleva los colores de la app */}
                <span className="relative grid size-5 shrink-0 place-items-center">
                  <input
                    type="checkbox"
                    className="peer size-5 cursor-pointer appearance-none rounded-sm border-[1.5px] border-line-strong bg-surface checked:border-primary checked:bg-primary"
                    aria-label={text.passages.choose(origin)}
                    checked={chosen.has(passage.id)}
                    onChange={() => {
                      onToggle(passage.id);
                    }}
                  />
                  <Check
                    aria-hidden
                    strokeWidth={3}
                    className="pointer-events-none absolute size-3.5 text-primary-fg opacity-0 peer-checked:opacity-100"
                  />
                </span>
              </label>
              <p className="text-sm leading-relaxed wrap-anywhere whitespace-pre-line text-fg">
                {passage.text}
              </p>
              {making?.passageId === passage.id ? (
                <ManualCardForm
                  session={session}
                  passage={passage}
                  initialQuote={making.quote}
                  deckName={deckName}
                  sourceTitle={material.sourceTitle}
                  onCancel={() => {
                    setMaking(null);
                  }}
                  onSaved={(deck) => {
                    setMaking(null);
                    setNotice(text.manual.saved(deck));
                    onSaved();
                  }}
                />
              ) : (
                <Button
                  size="sm"
                  variant="tint"
                  className="self-start pointer-coarse:min-h-touch"
                  aria-label={text.passages.makeCardFor(origin)}
                  onPointerDown={takeSelection}
                  onClick={() => {
                    if (selection.current === '') takeSelection();
                    const quote =
                      quoteFromSelection(selection.current, passage.text) ?? passage.text;
                    selection.current = '';
                    setNotice(null);
                    setMaking({ passageId: passage.id, quote });
                  }}
                >
                  {text.passages.makeCard}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function ManualCardForm({
  session,
  passage,
  initialQuote,
  deckName,
  sourceTitle,
  onCancel,
  onSaved,
}: {
  session: ReadySession;
  passage: Passage;
  initialQuote: string;
  deckName: string;
  sourceTitle: string;
  onCancel: () => void;
  onSaved: (deck: string) => void;
}) {
  const api = useDataApi();
  const [quote, setQuote] = useState(initialQuote);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const invalid =
      deckName.trim() === ''
        ? text.deck.required
        : !isQuoteInPassage(quote, passage.text)
          ? text.manual.quoteNotLiteral
          : front.trim() === ''
            ? text.manual.frontRequired
            : back.trim() === ''
              ? text.manual.backRequired
              : null;
    setProblem(invalid);
    if (invalid !== null) return;
    setSaving(true);
    try {
      const deck = await fileDeck(api, session.user, deckName);
      await saveQuotedCard(api, session.user, {
        deckId: deck.id,
        front,
        back,
        quote,
        passage: passage.text,
        sourceTitle,
      });
      onSaved(deck.name);
    } catch (error) {
      setProblem(
        error instanceof QuoteNotInPassageError
          ? text.manual.quoteNotLiteral
          : text.manual.saveError,
      );
      setSaving(false);
    }
  };

  return (
    <form
      aria-label={text.manual.title}
      className="mt-1 flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <TextAreaField
        label={text.manual.quoteLabel}
        hint={text.manual.quoteHint}
        value={quote}
        rows={3}
        onChange={(event) => {
          setQuote(event.target.value);
        }}
      />
      <TextAreaField
        label={text.manual.front}
        value={front}
        rows={2}
        onChange={(event) => {
          setFront(event.target.value);
        }}
      />
      <TextAreaField
        label={text.manual.back}
        value={back}
        rows={2}
        onChange={(event) => {
          setBack(event.target.value);
        }}
      />
      {problem ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" className="pointer-coarse:min-h-touch" disabled={saving}>
          {saving ? text.manual.saving : text.manual.save}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="pointer-coarse:min-h-touch"
          onClick={onCancel}
        >
          {text.manual.cancel}
        </Button>
      </div>
    </form>
  );
}
