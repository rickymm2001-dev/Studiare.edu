// Los cuatro momentos de estudio. Son pestañas. El momento elegido cuenta lo suyo y a un lado se ve su pantalla real. El
// encuadre de cada captura vive en portada-funciones.css con data-view. Las cuatro quedan montadas una sobre otra, así el
// recuadro no cambia de alto al elegir. La clase lleva dos recortes de la misma pantalla, el video y los apuntes, porque
// entera quedaría con letra ilegible. En el teléfono las pestañas solo llevan su nombre, de dos en dos, y lo que cuenta el
// momento elegido va debajo de su pantalla
import { useRef, useState, type KeyboardEvent } from 'react';
import { landingLaneText } from '@/i18n/lanes/landing';
import { SectionHead } from './SectionHead';
import { Shot } from './Shot';
import type { ShotName } from './shots';

const text = landingLaneText.pregrado.moments;

type MomentKey = keyof typeof text.items;
const MOMENTS: readonly { key: MomentKey; shot: ShotName; sizes?: string; alt?: string }[] = [
  { key: 'class', shot: 'clase-tableta', sizes: '1024px' },
  { key: 'review', shot: 'corte-hoy' },
  { key: 'decks', shot: 'corte-mazos' },
  { key: 'exam', shot: 'cuestionario-pc', sizes: '1300px', alt: text.items.exam.alt },
];

const tabId = (key: MomentKey) => `momento-${key}`;
const panelId = (key: MomentKey) => `momento-${key}-vista`;

/** A qué pestaña lleva cada tecla, desde la que tiene el foco */
function nextTab(key: string, current: number): number | null {
  const last = MOMENTS.length - 1;
  if (key === 'ArrowDown' || key === 'ArrowRight') return current === last ? 0 : current + 1;
  if (key === 'ArrowUp' || key === 'ArrowLeft') return current === 0 ? last : current - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  return null;
}

export function StudyMoments() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = MOMENTS[active];
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const next = nextTab(event.key, index);
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  };
  return (
    <section aria-labelledby="momentos-titulo" className="po-moments">
      <SectionHead id="momentos-titulo" title={text.title} level={3} />
      <div className="po-moments__grid">
        <div
          role="tablist"
          aria-label={text.tabsLabel}
          aria-orientation="vertical"
          className="po-moments__tabs"
        >
          {MOMENTS.map(({ key }, index) => (
            <button
              key={key}
              ref={(node) => {
                tabs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={tabId(key)}
              aria-controls={panelId(key)}
              aria-selected={index === active}
              aria-labelledby={`${tabId(key)}-titulo`}
              aria-describedby={`${tabId(key)}-texto`}
              tabIndex={index === active ? 0 : -1}
              className="po-moments__tab"
              onClick={() => {
                setActive(index);
              }}
              onKeyDown={(event) => {
                onKeyDown(event, index);
              }}
            >
              <span id={`${tabId(key)}-titulo`} className="po-moments__name">
                {text.items[key].title}
              </span>
              <span className="po-moments__swap" data-open={index !== active || undefined}>
                <span>{text.items[key].hint}</span>
              </span>
              <span className="po-moments__swap" data-open={index === active || undefined}>
                <span id={`${tabId(key)}-texto`}>{text.items[key].text}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="po-moments__stage">
          {MOMENTS.map(({ key, shot, sizes, alt }, index) => (
            <div
              key={key}
              role="tabpanel"
              id={panelId(key)}
              aria-labelledby={`${tabId(key)}-titulo`}
              aria-hidden={index !== active}
              inert={index !== active}
              data-active={index === active || undefined}
              className="po-moments__panel"
            >
              {key === 'class' ? (
                <div className="po-moments__view" data-view="video">
                  <Shot name={shot} sizes={sizes} alt="" />
                </div>
              ) : null}
              <div className="po-moments__view" data-view={key}>
                <Shot name={shot} sizes={sizes} alt={alt} />
              </div>
            </div>
          ))}
        </div>
        <p className="po-text po-moments__caption">{current && text.items[current.key].text}</p>
      </div>
    </section>
  );
}
