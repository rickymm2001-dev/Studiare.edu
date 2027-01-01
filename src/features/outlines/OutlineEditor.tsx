// Editor de apuntes en esquema (D-092). Una lista de viñetas anidadas donde Enter crea una línea,
// Tab la mete en la de arriba y Shift más Tab la saca. El editor solo maneja el árbol de líneas. Las
// marcas, las tarjetas y el guardado los resuelven el motor y quien lo usa. Va en una carga
// diferida porque TipTap pesa bastante y no se necesita fuera de Apuntes.
//
// Crear tarjetas sin memorizar marcas (B6 del plan del cambio). La línea del cursor cambia su viñeta
// por el botón Tarjeta con esta línea, y la barra tiene el botón Tarjeta. Los dos abren debajo de la
// línea los tipos de tarjeta, que escriben la marca por el alumno. El botón va en el lugar de la
// viñeta para no quitarle ancho al texto en el teléfono. La barra queda fija arriba, debajo del
// encabezado, así sigue a la mano con el teclado abierto, y sus botones miden 44 px. Si no cabe a lo
// ancho se recorre de lado sin mover la página.
//
// La vista Esquema de la clase usa este mismo editor con look notes, para verse como los apuntes por minuto de al lado. Sin
// recuadro, con las marcas como se leen, las herramientas en una fila discreta y, al pie, la barra que pinta la clase (foot).
// Apuntes y el ENARM no lo piden y se quedan igual
//
// Con readOnly el apunte solo se lee, por ejemplo en pregrado sin curso activo. El editor no deja escribir y no pinta
// la barra, el botón de tarjeta ni las ayudas de escritura. Saltar a una línea sigue igual.
import type { Editor } from '@tiptap/core';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import {
  Hash,
  IndentDecrease,
  IndentIncrease,
  Layers,
  Link2,
  Redo2,
  SquarePlus,
  Undo2,
} from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { track } from '@/data/analytics/catalog';
import { newId } from '@/data/ids';
import {
  docToOutline,
  outlineToDoc,
  type DocNode,
  type OutlineNode,
  type ParsedLine,
} from '@/engines/outline';
import type { LineCardKind, LineKind } from '@/engines/outlineLine';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { keepCaretInView, keepMenuInView } from './caretInView';
import { convertCurrentLine, currentLine, jumpToLine } from './editorCommands';
import { LineCardMenu } from './LineCardMenu';
import {
  outlineExtensions,
  setLineFlag,
  type LineFlag,
  type OutlineLimit,
} from './outlineExtensions';
import './outline.css';

/** Una herramienta del editor, para su fila y para el menú de quien lo usa */
export interface OutlineTool {
  key: 'indent' | 'outdent' | 'undo' | 'redo' | 'tag' | 'link';
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  run: () => void;
}

/** Lo que el editor le da al pie para que lo acomode */
export interface OutlineFoot {
  /** El botón de tarjeta. Es el mismo de la barra, así Esc le sigue llevando el foco */
  card: ReactNode;
  tools: readonly OutlineTool[];
  /** La fila de herramientas, si se pidió abajo */
  toolbar: ReactNode;
  /** Por qué no se aplicó un cambio que rebasa un tope. Siempre va en la página, así el lector de pantalla lo anuncia */
  notice: ReactNode;
}

export interface OutlineEditorProps {
  /** Las líneas con las que arranca. Para cargar otro apunte se vuelve a montar con otra key */
  nodes: readonly OutlineNode[];
  onChange: (nodes: OutlineNode[]) => void;
  /** Texto de la insignia de una línea con marca. Debe ser una función estable */
  badgeOf: (line: ParsedLine) => string | null;
  autoFocus?: boolean;
  /** Línea donde queda el cursor al abrir, por ejemplo la que se buscó o la de una plantilla */
  initialLine?: string | null;
  /**
   * El editor deja aquí cómo saltar a una línea por su id, para el esquema y las citas de la IA. Así
   * quien lo usa no carga ProseMirror antes de tiempo
   */
  jumpRef?: { current: ((nodeId: string) => void) | null };
  /**
   * Entrega el editor ya creado, por ejemplo para pedirle el foco o para las pruebas. makeCard hace tarjeta la línea del
   * cursor y dice si cambió algo. La clase la usa en su atajo, así no carga ProseMirror antes de tiempo
   */
  onReady?: (editor: Editor, makeCard: () => boolean) => void;
  /**
   * Dónde queda pegada la barra de herramientas al desplazarse, un valor de CSS como `0px`. Sin él va
   * debajo del encabezado de la app. Sirve cuando el editor vive en un panel con su propio desplazamiento
   */
  stickyTop?: string;
  /** Avisa el id de la línea donde está el cursor, y null si no está en una línea. Solo cuando cambia */
  onActiveLine?: (nodeId: string | null) => void;
  /**
   * Algo que se pinta a la derecha de una línea, alineado con su primer renglón, por ejemplo su minuto.
   * Devuelve null para las líneas que no llevan nada. Con esta propiedad el recuadro deja un margen a la
   * derecha. Debe cambiar de identidad cuando cambia lo que pinta, y no debe leer el editor
   */
  lineAside?: (nodeId: string) => ReactNode;
  /** notes es la forma de la clase. No cambia con el editor montado */
  look?: 'page' | 'notes';
  /** Otra etiqueta al final de la línea, como Duda. Debe cambiar de identidad cuando cambia lo que responde */
  flagOf?: LineFlag;
  /** Con look notes, la línea que va sonando, que se pinta sobre el pastel */
  activeLine?: string | null;
  /** Con look notes, lo que va al pie. Recibe el botón de tarjeta, que entonces ya no va en la barra */
  foot?: (parts: OutlineFoot) => ReactNode;
  /** La clase de ese botón, para que se vea como los que tiene a un lado */
  cardClassName?: string;
  /** Con look notes, la fila de herramientas va en el pie y no fija arriba */
  toolsBelow?: boolean;
  /**
   * Solo para leer. No deja escribir ni avisa cambios, y no pinta la barra, el botón de tarjeta, el menú de tipos ni las
   * ayudas de escritura. Puede cambiar con el editor montado
   */
  readOnly?: boolean;
}

/** Una línea con su lugar en el recuadro, para pintar lo que se le pone al lado */
interface AsideSpot {
  id: string;
  top: number;
  bottom: number;
  /** Dónde va lo que se le pone al lado, centrado en su primer renglón */
  aside: number;
}

/** Ancho que se reserva a la derecha cuando hay lineAside, el de un botón de minuto. En la clase lleva además su reloj */
const ASIDE_WIDTH = { page: '4.25rem', notes: '5rem' } as const;
/** El alto de lo que va al lado */
const ASIDE_HEIGHT = 28;

/** Cuánto baja algo de ese alto para quedar centrado en el primer renglón de una línea */
function centerOnLine(line: HTMLElement, height: number): number {
  const row = Number.parseFloat(getComputedStyle(line).lineHeight);
  // Sin hoja de estilos, como en las pruebas, vale el renglón de Apuntes
  return ((Number.isNaN(row) ? 28 : row) - height) / 2;
}

/** El orden de la fila de la clase. Lo que cambia la línea primero, y deshacer y rehacer al otro lado */
const NOTES_TOOLS: readonly OutlineTool['key'][] = [
  'indent',
  'outdent',
  'tag',
  'link',
  'undo',
  'redo',
];

/** El id de la línea del cursor, o null */
function activeLineId(editor: Editor): string | null {
  const { $head } = editor.state.selection;
  if ($head.parent.type.name !== 'paragraph' || $head.depth < 2) return null;
  const item = $head.node($head.depth - 1);
  if (item.type.name !== 'listItem') return null;
  const { nodeId } = item.attrs as { nodeId?: unknown };
  return typeof nodeId === 'string' ? nodeId : null;
}

/** Avisa de la línea del cursor cada vez que cambia. Lo pedido va en una ref, así no se reengancha */
function useActiveLine(
  editor: Editor,
  onActiveLine: ((nodeId: string | null) => void) | undefined,
) {
  const callback = useRef(onActiveLine);
  useEffect(() => {
    callback.current = onActiveLine;
  });
  const enabled = onActiveLine !== undefined;
  useEffect(() => {
    if (!enabled) return;
    let last: string | null | undefined;
    const check = () => {
      if (!editor.isInitialized || editor.isDestroyed) return;
      const next = activeLineId(editor);
      if (next === last) return;
      last = next;
      callback.current?.(next);
    };
    check();
    // La vista se une al documento después de crear el editor, y ahí ya hay una línea con el cursor
    const frame = requestAnimationFrame(check);
    editor.on('create', check);
    editor.on('transaction', check);
    editor.on('focus', check);
    return () => {
      cancelAnimationFrame(frame);
      editor.off('create', check);
      editor.off('transaction', check);
      editor.off('focus', check);
    };
  }, [editor, enabled]);
}

/** Dónde está cada línea con id, para pintarle lo que lleva al lado o detrás. Solo trabaja si se pidió */
function useAsideSpots(editor: Editor, box: RefObject<HTMLDivElement | null>, enabled: boolean) {
  const [spots, setSpots] = useState<AsideSpot[]>([]);
  useEffect(() => {
    if (!enabled) return;
    const measure = () => {
      const outer = box.current;
      if (!outer || !editor.isInitialized || editor.isDestroyed) return;
      const frame = outer.getBoundingClientRect();
      const next: AsideSpot[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name !== 'listItem') return true;
        const { nodeId } = node.attrs as { nodeId?: unknown };
        // El párrafo es el primer hijo de la línea
        const dom = editor.view.nodeDOM(pos + 1);
        if (typeof nodeId === 'string' && dom instanceof HTMLElement) {
          const rect = dom.getBoundingClientRect();
          const top = rect.top - frame.top;
          next.push({
            id: nodeId,
            top: Math.round(top),
            bottom: Math.round(rect.bottom - frame.top),
            aside: Math.round(top + centerOnLine(dom, ASIDE_HEIGHT)),
          });
        }
        return true;
      });
      setSpots((previous) =>
        previous.length === next.length &&
        previous.every((spot, index) => {
          const other = next[index];
          return (
            spot.id === other?.id &&
            spot.top === other.top &&
            spot.bottom === other.bottom &&
            spot.aside === other.aside
          );
        })
          ? previous
          : next,
      );
    };
    measure();
    // La vista de ProseMirror se une al documento después de crear el editor, así que se vuelve a medir ya montada
    const frame = requestAnimationFrame(measure);
    // El editor avisa create antes de darse por listo. En un recuadro que no cambia de alto al llenarse, como el del panel de
    // la clase, nadie volvía a medir y los minutos no salían hasta tocar los apuntes
    const onCreate = () => {
      queueMicrotask(measure);
    };
    editor.on('create', onCreate);
    editor.on('transaction', measure);
    window.addEventListener('resize', measure);
    // Un cambio de ancho recoloca los renglones aunque el documento no cambie
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (observer && box.current) observer.observe(box.current);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      editor.off('create', onCreate);
      editor.off('transaction', measure);
      window.removeEventListener('resize', measure);
    };
  }, [editor, box, enabled]);
  return enabled ? spots : [];
}

/** Dónde está la línea del cursor dentro del recuadro del editor, para poner su botón al lado */
interface LineSpot {
  pos: number;
  top: number;
  bottom: number;
  /** Donde empieza su texto, a la derecha de su viñeta */
  left: number;
  /** Dónde va su botón, centrado en su primer renglón */
  button: number;
  kind: LineKind;
  empty: boolean;
}

const sameSpot = (a: LineSpot, b: LineSpot) =>
  a.pos === b.pos &&
  a.top === b.top &&
  a.bottom === b.bottom &&
  a.left === b.left &&
  a.button === b.button &&
  a.kind === b.kind &&
  a.empty === b.empty;

/** Lado del botón de la línea. Cubre la viñeta y su área de toque llega a 44 px */
const LINE_BUTTON = 24;

/**
 * Sigue la línea del cursor y su lugar en pantalla. Se mide después de cada cambio del editor, al
 * enfocarlo y al cambiar el tamaño de la ventana
 */
function useLineSpot(editor: Editor, box: RefObject<HTMLDivElement | null>) {
  const [spot, setSpot] = useState<LineSpot | null>(null);
  const [focused, setFocused] = useState(false);
  // Si ya se entró al editor. Al salir a un botón del pie se sigue viendo de qué línea se trata
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const measure = () => {
      const outer = box.current;
      // Antes de montarse el editor todavía no tiene vista que medir
      const line = editor.isInitialized && !editor.isDestroyed ? currentLine(editor) : null;
      const dom = line ? editor.view.nodeDOM(line.pos) : null;
      if (!outer || !line || !(dom instanceof HTMLElement)) {
        setSpot(null);
        return;
      }
      const frame = outer.getBoundingClientRect();
      const rect = dom.getBoundingClientRect();
      const next: LineSpot = {
        pos: line.pos,
        top: Math.round(rect.top - frame.top),
        bottom: Math.round(rect.bottom - frame.top),
        left: Math.round(rect.left - frame.left),
        button: Math.round(rect.top - frame.top + centerOnLine(dom, LINE_BUTTON)),
        kind: line.kind,
        empty: line.text.trim() === '',
      };
      setSpot((previous) => (previous && sameSpot(previous, next) ? previous : next));
    };
    const onFocus = () => {
      setFocused(true);
      setEntered(true);
      measure();
    };
    const onBlur = () => {
      setFocused(false);
    };
    measure();
    editor.on('create', measure);
    editor.on('transaction', measure);
    editor.on('focus', onFocus);
    editor.on('blur', onBlur);
    window.addEventListener('resize', measure);
    return () => {
      editor.off('create', measure);
      editor.off('transaction', measure);
      editor.off('focus', onFocus);
      editor.off('blur', onBlur);
      window.removeEventListener('resize', measure);
    };
  }, [editor, box]);
  return { spot, focused, entered };
}

/** Que el botón no le quite el foco al editor al tocarlo */
const keepFocus = (event: { preventDefault: () => void }) => {
  event.preventDefault();
};

/** El fondo de una línea de la clase, detrás de su texto y del ancho del panel. No recibe clics */
function LineBand({ top, bottom, sounding }: { top: number; bottom: number; sounding: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-x-0 -z-10 rounded-[0.625rem] border',
        sounding ? 'border-indicator bg-primary-soft' : 'border-transparent bg-muted',
      )}
      style={{ top: top - 6, height: bottom - top + 12 }}
    />
  );
}

export function OutlineEditor({
  nodes,
  onChange,
  badgeOf,
  autoFocus = false,
  initialLine = null,
  jumpRef,
  onReady,
  stickyTop,
  onActiveLine,
  lineAside,
  look = 'page',
  flagOf,
  activeLine,
  foot,
  cardClassName,
  toolsBelow = false,
  readOnly = false,
}: OutlineEditorProps) {
  const text = t.outlines.editor;
  const notes = look === 'notes';
  const [initial] = useState(() => outlineToDoc(nodes, newId));
  // Cuando un cambio rebasaría un tope del apunte, el editor no lo aplica y aquí se explica por qué
  const [limit, setLimit] = useState<OutlineLimit | null>(null);
  const onLimit = useCallback((hit: OutlineLimit) => {
    setLimit(hit);
  }, []);
  const extensions = useMemo(
    () => outlineExtensions({ placeholder: text.placeholder, badgeOf, onLimit, drawn: notes }),
    [text.placeholder, badgeOf, onLimit, notes],
  );
  const firstTool = useRef<HTMLButtonElement | null>(null);
  const toolbar = useRef<HTMLDivElement | null>(null);
  const footer = useRef<HTMLDivElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const menuId = useId();
  // El menú de tipos de la línea, abierto con el ratón o el dedo, o con el teclado
  const [menu, setMenu] = useState<{ pos: number; keyboard: boolean } | null>(null);

  const editor = useEditor({
    extensions,
    content: initial,
    editable: !readOnly,
    autofocus: !readOnly && autoFocus && !initialLine ? 'end' : false,
    editorProps: {
      attributes: {
        class: notes ? 'outline-editor outline-notes' : 'outline-editor',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': text.label,
        ...(readOnly ? { 'aria-readonly': 'true' } : {}),
      },
      // La barra fija de arriba y la de navegación de abajo no deben tapar la línea donde escribes. Cuando se desplaza la
      // página se mide lo que se ve (caretInView), y en un panel con su propio desplazamiento quedan estos márgenes
      handleScrollToSelection: (view) => keepCaretInView(view, toolbar.current, footer.current),
      scrollMargin: { top: 140, bottom: 110, left: 0, right: 0 },
      // En el panel de la clase el renglón de las vistas y el pie van fijos, y un cursor detrás de ellos contaba como visible
      ...(notes
        ? {
            scrollMargin: { top: 72, bottom: 140, left: 0, right: 0 },
            scrollThreshold: { top: 56, bottom: 120, left: 0, right: 0 },
          }
        : {}),
      // Tab sirve para meter líneas. Esc devuelve el foco a las herramientas, así el teclado no
      // queda atrapado en el editor
      handleKeyDown: (_view, event) => {
        if (event.key !== 'Escape') return false;
        firstTool.current?.focus();
        return true;
      },
    },
    onUpdate: ({ editor: current }) => {
      // Solo para leer no hay cambios que avisar
      if (!current.isEditable) return;
      setLimit(null);
      onChange(docToOutline(current.getJSON() as DocNode, newId));
    },
  });

  // Al volver a pintarse, useEditor conserva si el editor deja escribir. Aquí se pone lo que pide readOnly, sin avisar
  // un cambio, que el apunte no tuvo
  useEffect(() => {
    if (editor.isEditable === readOnly) editor.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  useEffect(() => {
    onReady?.(editor, () => convertCurrentLine(editor, 'forward'));
  }, [editor, onReady]);

  useEffect(() => {
    if (!flagOf) return;
    const apply = () => {
      if (!editor.isDestroyed) setLineFlag(editor, flagOf);
    };
    if (editor.isInitialized) {
      apply();
      return;
    }
    editor.on('create', apply);
    return () => {
      editor.off('create', apply);
    };
  }, [editor, flagOf]);

  useEffect(() => {
    if (!jumpRef) return;
    jumpRef.current = (nodeId) => {
      jumpToLine(editor, nodeId);
    };
    return () => {
      jumpRef.current = null;
    };
  }, [editor, jumpRef]);

  // Al abrirse el teclado del teléfono solo se encoge lo que se ve, y la línea donde escribes puede quedar detrás. Lo mismo
  // al cambiar lo que hay fijo arriba. Ampliar con dos dedos no es un teclado
  useEffect(() => {
    const keep = () => {
      if (editor.isInitialized && !editor.isDestroyed && editor.isFocused) {
        keepCaretInView(editor.view, toolbar.current, footer.current);
      }
    };
    keep();
    const viewport = window.visualViewport;
    if (!viewport) return;
    let frame = 0;
    const onResize = () => {
      if (Math.abs(viewport.scale - 1) > 0.01) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(keep);
    };
    viewport.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', onResize);
    };
  }, [editor, stickyTop]);

  // La línea pedida al abrir, en cuanto el editor tiene vista
  useEffect(() => {
    if (!initialLine) return;
    const jump = () => {
      jumpToLine(editor, initialLine);
    };
    if (editor.isInitialized) {
      jump();
      return;
    }
    editor.on('create', jump);
    return () => {
      editor.off('create', jump);
    };
  }, [editor, initialLine]);

  const can = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      undo: current.can().undo(),
      redo: current.can().redo(),
    }),
  });

  const { spot, focused, entered } = useLineSpot(editor, box);
  useActiveLine(editor, onActiveLine);
  const asideSpots = useAsideSpots(editor, box, lineAside !== undefined);
  const sounding = notes ? asideSpots.find((one) => one.id === activeLine) : undefined;
  // El menú es de una línea. Si el cursor se va a otra, se cierra solo
  const openMenu = menu !== null && spot !== null && menu.pos === spot.pos ? menu : null;

  // Si el foco sale del editor a otro lugar que no sea el menú o el botón de la línea, el menú se
  // cierra. Tocar las opciones no le quita el foco al editor
  useEffect(() => {
    const onBlur = ({ event }: { event: FocusEvent }) => {
      const next = event.relatedTarget;
      if (next instanceof Node && box.current?.contains(next)) return;
      setMenu(null);
    };
    editor.on('blur', onBlur);
    return () => {
      editor.off('blur', onBlur);
    };
  }, [editor]);

  const toggleMenu = (keyboard: boolean) => {
    if (openMenu) {
      setMenu(null);
      return;
    }
    if (spot) setMenu({ pos: spot.pos, keyboard });
  };

  const choose = (kind: LineCardKind | 'none') => {
    setMenu(null);
    convertCurrentLine(editor, kind);
    // Medición de uso (B15, 1.5). Solo el tipo de tarjeta, nunca el texto de la línea
    if (kind !== 'none') track('outline_line_to_card', { card_kind: kind });
  };

  const tools: readonly OutlineTool[] = [
    {
      key: 'indent',
      label: text.indent,
      icon: <IndentIncrease aria-hidden />,
      run: () => editor.chain().focus().sinkListItem('listItem').run(),
    },
    {
      key: 'outdent',
      label: text.outdent,
      icon: <IndentDecrease aria-hidden />,
      run: () => editor.chain().focus().liftListItem('listItem').run(),
    },
    {
      key: 'undo',
      label: text.undo,
      icon: <Undo2 aria-hidden />,
      disabled: !can.undo,
      run: () => editor.chain().focus().undo().run(),
    },
    {
      key: 'redo',
      label: text.redo,
      icon: <Redo2 aria-hidden />,
      disabled: !can.redo,
      run: () => editor.chain().focus().redo().run(),
    },
    {
      key: 'tag',
      label: text.insertTag,
      icon: <Hash aria-hidden />,
      run: () => editor.chain().focus().insertContent(' #').run(),
    },
    {
      key: 'link',
      label: text.insertLink,
      icon: <Link2 aria-hidden />,
      run: () => {
        const { from } = editor.state.selection;
        editor
          .chain()
          .focus()
          .insertContent('[[]]')
          .setTextSelection(from + 2)
          .run();
      },
    },
  ];

  // El botón de la línea se ve mientras escribes en una línea con texto, o con su menú abierto. Solo para leer, nunca
  const showLineButton =
    !readOnly && spot !== null && !spot.empty && (focused || openMenu !== null);
  const menuOpen = readOnly ? null : openMenu;
  // En la clase el pie tapaba los tipos de las últimas líneas. El recuadro crece lo que miden mientras están abiertos
  const revealMenu = useCallback((panel: HTMLElement) => {
    const frame = box.current;
    if (!frame) return undefined;
    frame.style.minHeight = `${String(panel.offsetTop + panel.offsetHeight + 8)}px`;
    keepMenuInView(panel, toolbar.current, footer.current);
    return () => {
      frame.style.minHeight = '';
    };
  }, []);

  // El botón de tarjeta. Va primero en la barra, o en el pie de la clase
  const cardButton = (
    <Button
      ref={firstTool}
      type="button"
      variant={notes ? 'light' : 'secondary'}
      size={notes ? 'sm' : 'md'}
      className={cardClassName ?? 'shrink-0 px-3 max-sm:gap-1.5 max-sm:text-sm'}
      title={text.cardLabel}
      aria-label={text.cardLabel}
      aria-expanded={openMenu !== null}
      aria-controls={openMenu ? menuId : undefined}
      onMouseDown={keepFocus}
      onClick={(event) => {
        // detail 0 es un clic del teclado, con Enter o Espacio
        toggleMenu(event.detail === 0);
      }}
    >
      {notes ? <Layers aria-hidden /> : <SquarePlus aria-hidden />}
      <span>{text.card}</span>
    </Button>
  );

  const shownTools = notes
    ? NOTES_TOOLS.flatMap((key) => tools.filter((tool) => tool.key === key))
    : tools;
  const toolbarRow = (
    <div
      ref={toolbar}
      role="toolbar"
      aria-label={text.toolbar}
      className={
        notes
          ? cn(
              'flex items-center gap-0.5',
              // En el teléfono va fija debajo del video, sobre el fondo de la página y de orilla a orilla
              toolsBelow ? null : 'sticky z-10 -mx-5 bg-canvas px-5 py-0.5',
            )
          : // Debajo del encabezado fijo, que mide 3 rem y su borde en el teléfono y 4 rem en computadora
            'sticky top-app-bar z-10 -mx-1 flex gap-0.5 overflow-x-auto bg-surface px-1 py-1 sm:gap-1 lg:top-topbar lg:flex-wrap lg:overflow-visible'
      }
      {...(stickyTop !== undefined && !toolsBelow ? { style: { top: stickyTop } } : {})}
    >
      {foot ? null : cardButton}
      {shownTools.map((tool) => (
        <Button
          key={tool.key}
          type="button"
          variant={notes ? 'ghost' : 'secondary'}
          size="icon"
          className={cn(
            'shrink-0',
            notes ? 'text-fg-muted hover:text-heading [&_svg]:size-[1.125rem]' : null,
            notes && toolsBelow ? 'size-9 pointer-coarse:size-touch' : null,
            notes && tool.key === 'undo' ? 'ml-auto' : null,
          )}
          title={tool.label}
          aria-label={tool.label}
          disabled={tool.disabled ?? false}
          // Sin mousedown el botón le quita el foco al editor antes de actuar
          onMouseDown={keepFocus}
          onClick={() => {
            tool.run();
          }}
        >
          {tool.icon}
        </Button>
      ))}
    </div>
  );
  const notice = (
    <p
      role="status"
      className={cn(
        'text-sm font-medium text-warning',
        // Vacío no ocupa lugar entre los renglones del pie
        notes ? 'empty:-mb-2' : null,
      )}
    >
      {limit ? text.limits[limit] : ''}
    </p>
  );

  return (
    <div className={cn('flex flex-col gap-2', notes ? 'flex-1' : null)}>
      {readOnly || toolsBelow ? null : toolbarRow}
      <div
        ref={box}
        className={
          notes
            ? // El texto llena lo que sobra, así un clic en cualquier parte deja el cursor en los apuntes
              'relative isolate flex min-h-40 flex-1 flex-col pt-1'
            : 'relative rounded-lg border border-line-strong bg-surface p-3 focus-within:outline-2 focus-within:outline-focus'
        }
        {...(lineAside ? { style: { paddingRight: ASIDE_WIDTH[look] } } : {})}
      >
        {sounding ? <LineBand top={sounding.top} bottom={sounding.bottom} sounding /> : null}
        {notes && entered && spot && spot.top !== sounding?.top ? (
          <LineBand top={spot.top} bottom={spot.bottom} sounding={false} />
        ) : null}
        <EditorContent editor={editor} {...(notes ? { className: 'flex flex-1 flex-col' } : {})} />
        {lineAside
          ? asideSpots.map((aside) => {
              const content = lineAside(aside.id);
              if (content === null || content === undefined || content === false) return null;
              return (
                <div
                  key={aside.id}
                  data-line-aside={aside.id}
                  className={cn(
                    'absolute right-1 flex justify-end',
                    notes ? 'h-7 items-center' : null,
                  )}
                  style={{ top: aside.aside, width: `calc(${ASIDE_WIDTH[look]} - 0.5rem)` }}
                >
                  {content}
                </div>
              );
            })
          : null}
        {showLineButton ? (
          <button
            type="button"
            // El mismo botón está en la barra, que sí se alcanza con el teclado
            tabIndex={-1}
            title={text.lineButton}
            aria-label={text.lineButton}
            aria-expanded={openMenu !== null}
            aria-controls={openMenu ? menuId : undefined}
            className={cn(
              // Se ve de 24 px sobre la viñeta y su área de toque mide 44 px hacia la izquierda,
              // arriba y abajo, nunca sobre el texto de la línea
              'absolute flex items-center justify-center border text-primary-ink',
              notes ? 'rounded-full' : 'rounded-md',
              "before:absolute before:-inset-y-2.5 before:right-0 before:-left-5 before:content-['']",
              openMenu
                ? 'border-indicator bg-primary-soft'
                : cn('bg-surface', notes ? 'border-line' : 'border-line-strong'),
            )}
            // Centrado en el primer renglón de la línea y con aire antes del texto
            style={{
              top: spot.button,
              left: Math.max(0, spot.left - LINE_BUTTON - 4),
              width: LINE_BUTTON,
              height: LINE_BUTTON,
            }}
            onMouseDown={keepFocus}
            onClick={() => {
              toggleMenu(false);
            }}
          >
            {notes ? (
              <Layers aria-hidden className="size-3.5" />
            ) : (
              <SquarePlus aria-hidden className="size-4" />
            )}
          </button>
        ) : null}
        {menuOpen && spot ? (
          <LineCardMenu
            id={menuId}
            kind={spot.kind}
            empty={spot.empty}
            focusFirst={menuOpen.keyboard}
            style={{ top: spot.bottom + (notes ? 8 : 4) }}
            {...(notes ? { reveal: revealMenu } : {})}
            onChoose={choose}
            onClose={(returnFocus) => {
              setMenu(null);
              if (returnFocus) editor.commands.focus();
            }}
          />
        ) : null}
      </div>
      {foot && !readOnly ? (
        <div ref={footer} className="contents">
          {foot({
            card: cardButton,
            tools,
            toolbar: toolsBelow ? toolbarRow : null,
            notice,
          })}
        </div>
      ) : null}
      {readOnly || notes ? null : (
        <>
          {notice}
          {/* Las marcas siempre a la vista, también en el modo clase y en el teléfono. Cada marca va
          junta con lo que hace, y el renglón se parte en el espacio antes de cada punto, que queda
          fuera de lo que no se parte. Si ese espacio quedara dentro, el renglón no tendría dónde
          partirse y en el teléfono desbordaría la pantalla a lo ancho */}
          <p className="text-sm text-fg-muted">
            <span className="font-medium">{text.marksLabel}</span>
            {text.marks.map((entry) => (
              <Fragment key={entry.mark}>
                {' ·\u00a0'}
                <span className="whitespace-nowrap">
                  <code className="font-mono font-semibold text-fg">{entry.mark}</code> {entry.what}
                </span>
              </Fragment>
            ))}
          </p>
          {/* En el teléfono no hay teclas Esc ni Tab, ahí sirven los botones de la barra */}
          <p className="hidden text-sm text-fg-muted md:block">{text.escapeHint}</p>
        </>
      )}
    </div>
  );
}
