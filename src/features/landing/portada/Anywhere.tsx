// Estudia donde quieras, cuando quieras. La misma clase en computadora, tableta y teléfono
import { landingLaneText } from '@/i18n/lanes/landing';
import { SectionHead } from './SectionHead';
import { Shot } from './Shot';
import { SECTION_IDS } from './sections';
import type { ShotName } from './shots';

const text = landingLaneText.pregrado;

type DeviceKey = keyof typeof text.anywhere.devices;
const DEVICES: readonly [DeviceKey, ShotName, string][] = [
  ['computer', 'clase-pc', '(min-width: 1024px) 720px, 100vw'],
  ['tablet', 'clase-tableta', '(min-width: 1024px) 560px, 100vw'],
  ['phone', 'clase-tel', '300px'],
];

export function Anywhere() {
  const [first, second] = text.anywhere.titleLines;
  return (
    <section id={SECTION_IDS.anywhere} aria-labelledby="donde-titulo" className="po-section">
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
        <ul className="po-anywhere">
          {DEVICES.map(([key, shot, sizes]) => (
            <li key={key}>
              <h3 className="po-h3">{text.anywhere.devices[key].title}</h3>
              <p className="po-text">{text.anywhere.devices[key].text}</p>
              <div className="po-window">
                <Shot name={shot} sizes={sizes} />
              </div>
            </li>
          ))}
        </ul>
        <p className="po-note">{text.shotsNote}</p>
        <ul className="po-anywhere__facts">
          {text.anywhere.facts.map(([title, detail]) => (
            <li key={title}>
              <h3 className="po-h3">{title}</h3>
              <p className="po-text">{detail}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
