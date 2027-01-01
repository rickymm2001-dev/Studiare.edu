// Estudia donde quieras, cuando quieras. La misma clase en computadora, tableta y teléfono, los tres juntos sobre una mesa.
// El selector trae uno al frente y cambia el renglón de abajo. También se puede tocar el dispositivo, y con teclado se hace
// desde las pestañas con las flechas. No avanza solo. Los dispositivos se dibujan en portada-cierre.css
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { landingLaneText } from '@/i18n/lanes/landing';
import { SectionHead } from './SectionHead';
import { Shot } from './Shot';
import { SECTION_IDS } from './sections';

const text = landingLaneText.pregrado;

type DeviceKey = keyof typeof text.anywhere.devices;
const DEVICES: readonly DeviceKey[] = ['computer', 'tablet', 'phone'];

const tabId = (key: DeviceKey) => `donde-pestana-${key}`;
const panelId = (key: DeviceKey) => `donde-panel-${key}`;

/** La computadora dibujada, con una captura en la pantalla. También la usa la llamada final */
export function Laptop({ children }: { children: ReactNode }) {
  return (
    <div className="po-laptop">
      <div className="po-laptop__lid">
        <div className="po-laptop__screen">{children}</div>
      </div>
      <div aria-hidden className="po-laptop__base" />
    </div>
  );
}

const DRAWN: Record<DeviceKey, ReactNode> = {
  computer: (
    <Laptop>
      <Shot name="clase-pc" sizes="(min-width: 1280px) 590px, (min-width: 760px) 50vw, 90vw" />
    </Laptop>
  ),
  tablet: (
    <div className="po-tablet">
      <div className="po-tablet__screen">
        <Shot
          name="clase-tableta"
          sizes="(min-width: 1280px) 420px, (min-width: 760px) 36vw, 84vw"
        />
      </div>
    </div>
  ),
  phone: (
    <div className="po-phone">
      <div className="po-phone__screen">
        <Shot name="clase-tel" sizes="210px" />
      </div>
    </div>
  ),
};

/** En una pantalla angosta manda el teléfono, que es lo que la persona trae en la mano */
const firstDevice = (): DeviceKey =>
  typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 759px)').matches
    ? 'phone'
    : 'computer';

export function Anywhere() {
  const [current, setCurrent] = useState<DeviceKey>(firstDevice);
  const tabs = useRef<Partial<Record<DeviceKey, HTMLButtonElement | null>>>({});
  const [first, second] = text.anywhere.titleLines;

  const onKeyDown = (event: KeyboardEvent) => {
    const index = DEVICES.indexOf(current);
    const last = DEVICES.length - 1;
    const target = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key];
    const next = target === undefined ? undefined : DEVICES[target];
    if (!next) return;
    event.preventDefault();
    setCurrent(next);
    tabs.current[next]?.focus();
  };

  return (
    <section
      id={SECTION_IDS.anywhere}
      aria-labelledby="donde-titulo"
      className="po-section po-section--tight po-section--band po-anywhere"
    >
      <div className="po-container">
        <SectionHead
          id="donde-titulo"
          title={
            <>
              <span>{first}</span> <span>{second}</span>
            </>
          }
          intro={text.anywhere.intro}
        />
        <div className="po-stage po-anywhere__stage" data-current={current}>
          {DEVICES.map((key) => (
            <div
              key={key}
              className="po-anywhere__device"
              data-device={key}
              onClick={() => {
                setCurrent(key);
              }}
            >
              {DRAWN[key]}
            </div>
          ))}
        </div>
        <div
          role="tablist"
          aria-label={text.anywhere.tabsLabel}
          className="po-anywhere__tabs"
          onKeyDown={onKeyDown}
        >
          {DEVICES.map((key) => (
            <button
              key={key}
              ref={(node) => {
                tabs.current[key] = node;
              }}
              type="button"
              role="tab"
              id={tabId(key)}
              aria-selected={key === current}
              aria-controls={panelId(key)}
              tabIndex={key === current ? 0 : -1}
              className="po-anywhere__tab"
              onClick={() => {
                setCurrent(key);
              }}
            >
              <span aria-hidden className="po-anywhere__glyph" data-glyph={key} />
              {text.anywhere.devices[key].label}
            </button>
          ))}
        </div>
        <div className="po-anywhere__foot">
          <div className="po-anywhere__panels">
            {DEVICES.map((key) => (
              <div
                key={key}
                role="tabpanel"
                id={panelId(key)}
                aria-labelledby={tabId(key)}
                className="po-anywhere__panel"
                data-active={key === current}
              >
                <h3 className="po-h3">{text.anywhere.devices[key].title}</h3>
                <p className="po-text">{text.anywhere.devices[key].text}</p>
              </div>
            ))}
            <p className="po-note">{text.shotsNote}</p>
          </div>
          <ul className="po-anywhere__facts">
            {text.anywhere.facts.map(([title, detail]) => (
              <li key={title}>
                <h3 className="po-h3">{title}</h3>
                <p className="po-text">{detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
