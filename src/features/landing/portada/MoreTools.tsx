// Más herramientas. Una fila que pasa sola y vuelve a empezar. Se detiene con el puntero encima, con el foco en la fila, fuera
// de la pantalla o con su botón, y también se desliza con el dedo. La lista va dos veces, la segunda escondida para el lector
// de pantalla, para que la vuelta no se note. Con reducir movimiento solo avanza a mano
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Link2,
  MessageCircleQuestion,
  Pause,
  Play,
  Search,
  Timer,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { landingLaneText } from '@/i18n/lanes/landing';
import { reducedMotion, useAutoStep, useOnScreen } from './hooks';
import { SectionHead } from './SectionHead';

const text = landingLaneText.pregrado.more;

type MoreKey = keyof typeof text.items;
const TOOLS: readonly [MoreKey, typeof Timer][] = [
  ['pomodoro', Timer],
  ['calendar', CalendarCheck],
  ['search', Search],
  ['links', Link2],
  ['doubts', MessageCircleQuestion],
];

const COUNT = TOOLS.length;
export const MORE_INTERVAL_MS = 4200;
/** Cuánto se espera sin movimiento para dar por terminado un deslizamiento */
const SETTLE_MS = 140;

/** Lo que mide una herramienta con su espacio. Cero si todavía no hay medidas, como en jsdom */
function strideOf(list: HTMLElement): number {
  const [first, second] = list.children;
  if (!(first instanceof HTMLElement) || !(second instanceof HTMLElement)) return 0;
  return second.offsetLeft - first.offsetLeft;
}

/**
 * Lleva la fila a una herramienta por el camino corto, en la lista o en su copia. Si de ese lado ya no hay fila, antes salta
 * una vuelta completa, que se ve igual. No usa scroll-snap porque el navegador recuerda el último punto donde quedó y, después
 * de ese salto, regresaba la fila hasta él
 */
function slideTo(list: HTMLElement, step: number): void {
  const stride = strideOf(list);
  if (stride <= 0) return;
  const loop = stride * COUNT;
  const from = list.scrollLeft;
  let left = step * stride;
  const twin = left + loop;
  const reachable = twin <= list.scrollWidth - list.clientWidth;
  if (reachable && Math.abs(twin - from) < Math.abs(left - from)) left = twin;
  const distance = left - from;
  if (Math.abs(distance) < 2) return;
  if (Math.abs(distance) > loop / 2) list.scrollLeft = from + Math.sign(distance) * loop;
  list.scrollTo({ left, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/** Si el foco llegó con el teclado. Un clic en una flecha no debe dejar la fila detenida */
function byKeyboard(target: EventTarget & Element): boolean {
  return target.matches(':focus-visible');
}

function ToolItem({ tool, copy = false }: { tool: (typeof TOOLS)[number]; copy?: boolean }) {
  const [key, Icon] = tool;
  return (
    <li className="po-more__item" aria-hidden={copy || undefined}>
      <Icon aria-hidden />
      <h4 className="po-h3">{text.items[key].title}</h4>
      <p className="po-text">{text.items[key].text}</p>
    </li>
  );
}

export function MoreTools() {
  const track = useRef<HTMLUListElement>(null);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [focused, setFocused] = useState(false);
  const visible = useOnScreen(track, 0.4);
  const still = reducedMotion();
  const running = !paused && !held && !focused && visible && !still;
  const { step, go } = useAutoStep(COUNT, { interval: MORE_INTERVAL_MS, running });

  const first = useRef(true);
  useEffect(() => {
    // Al entrar ya está en la primera. Sin esto la página bajaría sola hasta aquí
    if (first.current) {
      first.current = false;
      return;
    }
    if (track.current) slideTo(track.current, step);
  }, [step]);

  // Después de deslizar con el dedo, la fila se acomoda en la herramienta más cercana y ese es el paso
  useEffect(() => {
    const list = track.current;
    if (!list) return;
    let timer = 0;
    let touching = false;
    const settle = () => {
      const stride = strideOf(list);
      if (stride <= 0 || touching) return;
      const nearest = Math.round(list.scrollLeft / stride) % COUNT;
      slideTo(list, nearest);
      go(nearest);
    };
    const wait = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, SETTLE_MS);
    };
    const hold = () => {
      touching = true;
    };
    const release = () => {
      touching = false;
      wait();
    };
    list.addEventListener('scroll', wait, { passive: true });
    list.addEventListener('touchstart', hold, { passive: true });
    list.addEventListener('touchend', release, { passive: true });
    list.addEventListener('touchcancel', release, { passive: true });
    return () => {
      window.clearTimeout(timer);
      list.removeEventListener('scroll', wait);
      list.removeEventListener('touchstart', hold);
      list.removeEventListener('touchend', release);
      list.removeEventListener('touchcancel', release);
    };
  }, [go]);

  return (
    <section aria-labelledby="mas-titulo" className="po-more">
      <div className="po-more__head">
        <SectionHead id="mas-titulo" title={text.title} level={3} align="start" />
        <div className="po-more__controls">
          <span aria-hidden className="po-more__strip" data-running={running || undefined}>
            {TOOLS.map(([key], index) => (
              <span key={key} data-active={index === step || undefined} />
            ))}
          </span>
          {still ? null : (
            <button
              type="button"
              className="po-iconbtn"
              aria-label={paused ? text.play : text.pause}
              onClick={() => {
                setPaused(!paused);
              }}
            >
              {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
            </button>
          )}
          <div
            className="po-more__arrows"
            onFocus={(event) => {
              setFocused(byKeyboard(event.target));
            }}
            onBlur={() => {
              setFocused(false);
            }}
          >
            <button
              type="button"
              className="po-iconbtn"
              aria-label={text.previous}
              onClick={() => {
                go(step - 1);
              }}
            >
              <ChevronLeft aria-hidden />
            </button>
            <button
              type="button"
              className="po-iconbtn"
              aria-label={text.next}
              onClick={() => {
                go(step + 1);
              }}
            >
              <ChevronRight aria-hidden />
            </button>
          </div>
        </div>
      </div>
      <ul
        ref={track}
        aria-label={text.listLabel}
        tabIndex={0}
        className="po-more__track"
        onPointerEnter={() => {
          setHeld(true);
        }}
        onPointerLeave={() => {
          setHeld(false);
        }}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
        }}
        onKeyDown={(event) => {
          const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
          if (move === undefined) return;
          event.preventDefault();
          go(step + move);
        }}
      >
        {TOOLS.map((tool) => (
          <ToolItem key={tool[0]} tool={tool} />
        ))}
        {TOOLS.map((tool) => (
          <ToolItem key={`${tool[0]}-copia`} tool={tool} copy />
        ))}
      </ul>
    </section>
  );
}
