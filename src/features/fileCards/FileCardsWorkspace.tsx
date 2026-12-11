// Lo de adentro de Tarjetas desde tus archivos. Primero se elige un archivo o se pega un texto, que se lee aquí mismo
// en el navegador. Luego se ven los pasajes con su origen. De cada pasaje sale una tarjeta a mano con la frase que el
// alumno seleccionó como cita literal, para todos. Y los pasajes marcados van a la IA, solo con el alcance ai
// (FileCardsAi). Todas las tarjetas caen en un mazo propio con el nombre del archivo, que se puede cambiar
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
import { TextAreaField, TextField } from '@/ui/components/field';
import { FileChooser } from '@/ui/components/file-chooser';
import type { ReadySession } from '../shared/RequireSession';
import type { LoadToolsAccess } from '../shared/useToolsAccess';
import { FileCardsAi } from './FileCardsAi';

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

const originOf = (passage: Passage) =>
  text.passages.origin[passage.kind](passage.from, passage.to);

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

  return (
    <div className="flex flex-col gap-5">
      <Card aria-labelledby="archivo-cargado" className="flex flex-col gap-3">
        <CardHeader>
          <CardTitle id="archivo-cargado">{text.source.title}</CardTitle>
          <CardDescription>
            {text.source.loaded(material.sourceTitle, material.passages.length)}
          </CardDescription>
        </CardHeader>
        {material.truncated ? (
          <p className="text-sm text-warning">{text.source.truncated}</p>
        ) : null}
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
          <p className="text-sm text-fg-muted">{text.manual.savedCount(savedCount)}</p>
        ) : null}
        <p className="text-sm text-fg-muted">{text.source.privacy}</p>
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => {
            setMaterial(null);
          }}
        >
          {text.source.another}
        </Button>
      </Card>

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
  const [problem, setProblem] = useState<string | null>(null);

  const fail = (error: unknown) => {
    setProblem(
      error instanceof FileTextError ? text.source.errors[error.code] : text.source.errors.corrupt,
    );
  };

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    setFileName(file.name);
    const limits = readOptions?.limits ?? FILE_TEXT_LIMITS;
    // El tamaño se mira antes de leer el archivo a memoria
    if (file.size > limits.maxBytes) {
      fail(new FileTextError('too_large'));
      return;
    }
    setReading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const read = await readFileText({ name: file.name, bytes }, readOptions ?? {});
      onLoaded(materialOf(read, titleOfFile(file.name), file.name));
    } catch (error) {
      fail(error);
    } finally {
      setReading(false);
    }
  };

  const takePasted = () => {
    setProblem(null);
    try {
      onLoaded(materialOf(pastedText(pasted), text.source.pastedTitle, text.source.pastedTitle));
    } catch (error) {
      fail(error);
    }
  };

  return (
    <Card aria-labelledby="tu-material" className="flex flex-col gap-4">
      <CardHeader>
        <CardTitle id="tu-material">{text.source.title}</CardTitle>
        <CardDescription>{text.source.privacy}</CardDescription>
      </CardHeader>
      <div className="flex flex-col gap-1">
        <label id={`${fileId}-etiqueta`} htmlFor={fileId} className="font-medium">
          {text.source.fileLabel}
        </label>
        <FileChooser
          id={fileId}
          labelledBy={`${fileId}-etiqueta`}
          describedBy={`${fileId}-ayuda`}
          accept={FILE_ACCEPT}
          disabled={reading}
          fileName={fileName}
          chooseText={text.source.chooseFile}
          emptyText={text.source.noFileChosen}
          onChoose={loadFile}
        />
        <p id={`${fileId}-ayuda`} className="text-sm text-fg-muted">
          {text.source.fileHint}
        </p>
        {reading ? (
          <p role="status" className="text-sm font-medium">
            {text.source.reading}
          </p>
        ) : null}
      </div>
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
          rows={6}
          onChange={(event) => {
            setPasted(event.target.value);
          }}
        />
        <Button type="submit" variant="secondary" className="self-start" disabled={reading}>
          {text.source.usePasted}
        </Button>
      </form>
      {problem ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {problem}
        </p>
      ) : null}
    </Card>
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
  const [making, setMaking] = useState<{ passageId: string; quote: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // La selección se toma al bajar el puntero, antes de que el clic en el botón la pueda quitar
  const selection = useRef('');
  const takeSelection = () => {
    selection.current =
      typeof window === 'undefined' ? '' : (window.getSelection()?.toString() ?? '');
  };

  return (
    <section aria-labelledby="pasajes-titulo" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="pasajes-titulo" className="text-lg font-semibold">
          {text.passages.title}
        </h2>
        <p className="text-sm text-fg-muted">{text.passages.intro}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            onAll(true);
          }}
        >
          {text.passages.chooseAll}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            onAll(false);
          }}
        >
          {text.passages.chooseNone}
        </Button>
        <span className="text-sm text-fg-muted">{text.passages.chosen(chosen.size)}</span>
      </div>
      {notice ? (
        <p role="status" className="text-sm font-medium">
          {notice}
        </p>
      ) : null}
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {material.passages.map((passage) => {
          const origin = originOf(passage);
          return (
            <li
              key={passage.id}
              className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-3 shadow-card"
            >
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--color-primary)]"
                  aria-label={text.passages.choose(origin)}
                  checked={chosen.has(passage.id)}
                  onChange={() => {
                    onToggle(passage.id);
                  }}
                />
                <span className="text-sm font-semibold text-fg-muted">{origin}</span>
              </div>
              <p className="whitespace-pre-line">{passage.text}</p>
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
                  variant="secondary"
                  className="self-start"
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
    </section>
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
      className="flex flex-col gap-2 rounded-lg border border-line p-3"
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
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? text.manual.saving : text.manual.save}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          {text.manual.cancel}
        </Button>
      </div>
    </form>
  );
}
