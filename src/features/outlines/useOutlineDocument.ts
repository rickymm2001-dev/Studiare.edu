// El apunte abierto, sin su acomodo. Guarda solo lo que el alumno escribe, avisa cuando otra ventana lo cambió, y guarda el
// mazo y el tema en la misma fila que el guardado automático. Lo usan la página del ENARM (OutlinePage) y la de pregrado
// (OutlineWorkspace), así las dos guardan igual
import { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { screenPath } from '@/app/screens';
import { useDataApi } from '@/data/context';
import type { Deck } from '@/data/schemas/decks';
import type { Outline } from '@/data/schemas/outlines';
import {
  OutlineConflictError,
  createOutline,
  deleteOutline,
  saveOutline,
  updateOutlineSettings,
  type OutlineDeckChoice,
} from '@/data/usecases/outlines';
import { deckPath } from '@/engines/deckTree';
import {
  backlinks,
  freeSubjects,
  planCards,
  resolveLinks,
  type OutlineNode,
  type OutlineSubject,
} from '@/engines/outline';
import { t } from '@/i18n/es-MX';
import type { ReadySession } from '../shared/RequireSession';
import type { SettingsResult } from './OutlineSettings';
import { useOutlineAutosave, type SaveStatus } from './useOutlineAutosave';

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: t.outlines.editor.saved,
  saving: t.outlines.editor.saving,
  unsaved: t.outlines.editor.unsaved,
  error: t.outlines.editor.saveFailed,
};

export interface OutlineViewProps {
  session: ReadySession;
  outline: Outline;
  /** Todos los apuntes del alumno, para resolver enlaces y sugerir materias */
  outlines: readonly Outline[];
  decks: readonly Deck[];
  /** Línea donde queda el cursor al abrir, como la de un resultado de la búsqueda */
  initialLine?: string | null;
  /** Solo para leer, sin curso activo en pregrado */
  readOnly?: boolean;
}

export function useOutlineDocument({
  session,
  outline,
  outlines,
  decks,
  readOnly = false,
}: OutlineViewProps) {
  const api = useDataApi();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const text = t.outlines;
  // El modo clase es para escribir rápido, así que solo para leer no aplica
  const classMode = !readOnly && params.get('modo') === 'clase';
  const [recallOpen, setRecallOpen] = useState(false);

  // El editor y el título se alimentan una sola vez del apunte guardado y de ahí en adelante mandan
  // ellos. Si no, cada guardado volvería a cargar el editor y le quitaría el cursor
  const [nodes, setNodes] = useState<OutlineNode[]>(() => [...outline.nodes]);
  const [title, setTitle] = useState(outline.title);
  const [titleError, setTitleError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [keepCards, setKeepCards] = useState(false);
  // El editor deja aquí cómo saltar a una línea. Así esta pantalla no carga ProseMirror, que llega
  // con el editor en su pieza diferida
  const jumpRef = useRef<((nodeId: string) => void) | null>(null);
  const jump = useCallback((nodeId: string) => {
    jumpRef.current?.(nodeId);
  }, []);

  // La fecha del apunte que esta ventana tiene abierto. Si otra ventana lo guardó después, guardar
  // aquí lo pisaría, así que el guardado avisa en lugar de escribir. Lo mismo el mazo y el tema
  const baseUpdatedAt = useRef(outline.updatedAt);
  const { status, error, schedule, flush, flushThen } = useOutlineAutosave(async (payload) => {
    const saved = await saveOutline(api, session.user, {
      outlineId: outline.id,
      title: payload.title,
      nodes: payload.nodes,
      expectedUpdatedAt: baseUpdatedAt.current,
    });
    baseUpdatedAt.current = saved.outline.updatedAt;
  });
  // El mazo y el tema no se guardaron porque otra ventana cambió el apunte. Sale el mismo aviso
  // que cuando choca el guardado del editor
  const [settingsConflict, setSettingsConflict] = useState(false);
  const conflict = error instanceof OutlineConflictError || settingsConflict;

  const deferredNodes = useDeferredValue(nodes);
  const plan = useMemo(() => planCards(deferredNodes), [deferredNodes]);
  const cardTotal = plan.plans.length;
  const others = useMemo(
    () => outlines.filter((entry) => entry.id !== outline.id),
    [outlines, outline.id],
  );
  const suggestions = useMemo(() => freeSubjects(outlines), [outlines]);
  const links = useMemo(() => {
    const current = { id: outline.id, title, nodes: deferredNodes };
    const resolved = resolveLinks(current, [current, ...others]);
    return {
      targets: resolved.targets.flatMap((id) => {
        const target = others.find((entry) => entry.id === id);
        return target ? [{ id, title: target.title }] : [];
      }),
      missing: resolved.missing,
      backlinks: backlinks(current, [current, ...others]),
    };
  }, [outline.id, title, deferredNodes, others]);

  const deck = decks.find((entry) => entry.id === outline.deckId);
  const deckName = deck ? deckPath(decks, deck.id).join(' › ') : '';

  // Un título vacío no se guarda, el anterior se queda hasta que se escriba otro
  const onNodes = (next: OutlineNode[]) => {
    if (readOnly) return;
    setNodes(next);
    schedule({ nodes: next, title: title.trim() || outline.title });
  };
  const onTitle = (next: string) => {
    if (readOnly) return;
    setTitle(next);
    const clean = next.trim();
    setTitleError(clean === '');
    // Un título vacío no se guarda, el anterior se queda hasta que se escriba otro
    if (clean !== '') schedule({ nodes, title: clean });
  };

  const saveSettings = async (
    choice: OutlineDeckChoice,
    subject: OutlineSubject | null,
  ): Promise<SettingsResult> => {
    setBusy(true);
    setProblem(null);
    try {
      // Primero se guarda lo pendiente, así el cambio de mazo y tema ve lo último que escribiste. Va
      // en la fila del guardado automático, así ninguno de los dos pisa la fecha que espera el otro
      await flushThen(async (flushed) => {
        // Lo pendiente chocó con otra ventana. Seguir pisaría sus líneas en el siguiente guardado.
        // Otra falla, como la del mazo borrado, sí sigue, porque elegir otro mazo la arregla
        if (!flushed.saved && flushed.error instanceof OutlineConflictError) throw flushed.error;
        const updated = await updateOutlineSettings(api, session.user, {
          outlineId: outline.id,
          deck: choice,
          subject,
          expectedUpdatedAt: baseUpdatedAt.current,
        });
        baseUpdatedAt.current = updated.outline.updatedAt;
      });
      // Si algo no se pudo guardar por el mazo, ahora sí se guarda
      void flush();
      return 'saved';
    } catch (failure) {
      if (failure instanceof OutlineConflictError) {
        setSettingsConflict(true);
        return 'conflict';
      }
      return 'failed';
    } finally {
      setBusy(false);
    }
  };

  const setClassMode = (on: boolean) => {
    const next = new URLSearchParams(params);
    if (on) next.set('modo', 'clase');
    else next.delete('modo');
    next.delete('linea');
    setParams(next, { replace: true });
  };

  const createMissing = async (missingTitle: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await createOutline(api, session.user, { title: missingTitle });
    } catch {
      setProblem(text.createFailed);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setProblem(null);
    try {
      // Lo pendiente se guarda antes, para que borrar vea las tarjetas más recientes
      await flush();
      await deleteOutline(api, session.user, outline.id, { keepCards });
      void navigate(screenPath('outlines'));
    } catch {
      setProblem(text.remove.failed);
      setBusy(false);
    }
  };

  return {
    classMode,
    setClassMode,
    recallOpen,
    setRecallOpen,
    nodes,
    deferredNodes,
    title,
    titleError,
    onNodes,
    onTitle,
    busy,
    problem,
    status,
    statusText:
      status === 'error' && !conflict && error instanceof RangeError
        ? text.editor.saveInvalid
        : STATUS_TEXT[status],
    conflict,
    flush,
    plan,
    cardTotal,
    links,
    suggestions,
    deck,
    deckName,
    keepCards,
    setKeepCards,
    saveSettings,
    createMissing,
    remove,
    jumpRef,
    jump,
  };
}
