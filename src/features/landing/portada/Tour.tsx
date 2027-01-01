// Recorre Studiare por dentro. Una ventana grande y, a la derecha, un recuadro de color sólido por pantalla que la cambia.
// Son pestañas de verdad, con flechas. Pasan solas mientras se ven y esperan con el puntero encima o con el foco adentro.
// Elegir una las detiene, y el botón de pausa también. Con reducir movimiento no avanzan y el botón no sale.
// Qué pantallas hay y en qué orden sale de text.tour.screens. Aquí solo se les pone su captura
import { Pause, Play } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { landingLaneText } from '@/i18n/lanes/landing';
import { reducedMotion, useAutoStep, useOnScreen } from './hooks';
import { SectionHead } from './SectionHead';
import { Shot } from './Shot';
import { SECTION_IDS } from './sections';
import { SHOTS, type ShotName } from './shots';

const text = landingLaneText.pregrado;

/** La pantalla completa y el recorte que la cuenta en el teléfono, donde la completa no se alcanza a leer */
const SHOTS_BY_SCREEN: Partial<Record<string, { full: ShotName; crop: ShotName }>> = {
  review: { full: 'repaso-pc', crop: 'corte-repaso' },
  decks: { full: 'mazos-pc', crop: 'corte-mazos' },
  notes: { full: 'apuntes-pc', crop: 'corte-tarjeta-desde-nota' },
  calendar: { full: 'calendario-pc', crop: 'corte-calendario' },
};

const SCREENS = Object.entries(text.tour.screens).flatMap(([key, copy]) => {
  const shots = SHOTS_BY_SCREEN[key];
  return shots ? [{ key, ...copy, ...shots }] : [];
});

const INTERVAL_MS = 5600;
const PANEL_ID = 'recorrido-pantalla';
const tabId = (key: string) => `recorrido-${key}`;

const ARROWS: Partial<Record<string, number>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
};

export function Tour() {
  const root = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const onScreen = useOnScreen(root, 0.35);
  const [stopped, setStopped] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const still = reducedMotion();
  const running = onScreen && !stopped && !hovered && !focused && !still;
  const { step, go } = useAutoStep(SCREENS.length, { interval: INTERVAL_MS, running });
  // Las capturas se piden de una en una, la que sigue mientras se ve la de ahora
  const [asked, setAsked] = useState(1);
  if (step + 1 > asked) setAsked(step + 1);
  const current = SCREENS[step];

  const choose = (next: number) => {
    setStopped(true);
    go(next);
  };
  const onTabKey = (event: KeyboardEvent) => {
    const last = SCREENS.length - 1;
    const move = ARROWS[event.key];
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : move === undefined
            ? null
            : (step + move + SCREENS.length) % SCREENS.length;
    if (next === null) return;
    event.preventDefault();
    choose(next);
    tabs.current[next]?.focus();
  };

  return (
    <section
      id={SECTION_IDS.tour}
      aria-labelledby="producto-titulo"
      className="po-section po-section--tight po-section--band"
    >
      <div className="po-container">
        <SectionHead id="producto-titulo" title={text.tour.title} intro={text.tour.intro} />
        <div ref={root} className="po-tour" data-running={running || undefined}>
          <div
            className="po-tour__screens"
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setHovered(true);
            }}
            onPointerLeave={() => {
              setHovered(false);
            }}
            onFocus={() => {
              setFocused(true);
            }}
            onBlur={() => {
              setFocused(false);
            }}
          >
            <div
              role="tablist"
              aria-label={text.tour.tabsLabel}
              aria-orientation="vertical"
              className="po-tour__tabs"
              onKeyDown={onTabKey}
            >
              {SCREENS.map(({ key, label, text: about }, index) => (
                <button
                  key={key}
                  ref={(node) => {
                    tabs.current[index] = node;
                  }}
                  type="button"
                  role="tab"
                  id={tabId(key)}
                  aria-selected={index === step}
                  aria-controls={PANEL_ID}
                  aria-labelledby={`${tabId(key)}-nombre`}
                  aria-describedby={`${tabId(key)}-texto`}
                  tabIndex={index === step ? 0 : -1}
                  className="po-tour__tab"
                  onClick={() => {
                    choose(index);
                  }}
                >
                  <span id={`${tabId(key)}-nombre`} className="po-tour__name">
                    {label}
                  </span>
                  <span id={`${tabId(key)}-texto`} className="po-tour__about">
                    {about}
                  </span>
                  <span
                    className="po-tour__time"
                    aria-hidden
                    style={{ animationDuration: `${String(INTERVAL_MS)}ms` }}
                  />
                </button>
              ))}
            </div>
            <div
              id={PANEL_ID}
              role="tabpanel"
              aria-labelledby={current ? `${tabId(current.key)}-nombre` : undefined}
              tabIndex={0}
              className="po-tour__panel"
              // Con el dedo no hay puntero encima. Tocar la ventana la deja quieta
              onPointerDown={() => {
                setStopped(true);
              }}
            >
              <div className="po-window po-tour__window">
                {SCREENS.slice(0, asked + 1).map(({ key, full, crop }, index) => (
                  <div
                    key={key}
                    className="po-tour__screen"
                    data-active={index === step || undefined}
                    aria-hidden={index !== step}
                  >
                    <picture>
                      <source
                        media="(max-width: 639px)"
                        srcSet={SHOTS[crop].large}
                        width={SHOTS[crop].width}
                        height={SHOTS[crop].height}
                      />
                      <Shot
                        name={full}
                        sizes="(min-width: 1280px) 850px, (min-width: 1024px) 64vw, 94vw"
                      />
                    </picture>
                  </div>
                ))}
              </div>
              <p className="po-text po-tour__caption">{current?.text}</p>
            </div>
          </div>
          <div className="po-tour__foot">
            <p className="po-note">{text.shotsNote}</p>
            {still ? null : (
              <button
                type="button"
                className="po-iconbtn"
                aria-label={stopped ? text.tour.play : text.tour.pause}
                title={stopped ? text.tour.play : text.tour.pause}
                onClick={() => {
                  setStopped(!stopped);
                }}
              >
                {stopped ? <Play aria-hidden /> : <Pause aria-hidden />}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
