// Las tres herramientas de estudio, en tres columnas (rediseño de Ricardo del 13 de diciembre de 2026). Cada una lleva
// su texto y, debajo, una mini maqueta hecha en HTML y CSS con datos de ejemplo. La leyenda de ilustración va una
// sola vez, visible, bajo las tres. No promete calificaciones. El nivel de dificultad con IA va marcado como
// próximamente. El simulador de parcial solo sale con su bandera (partialExam), y sin él quedan dos columnas. El texto
// vive en src/i18n/lanes/landing.ts
import { Check, Sparkles, Timer } from 'lucide-react';
import { landingLaneText } from '@/i18n/lanes/landing';

const text = landingLaneText.pregrado;
const tools = text.tools;

function Mock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <figure className="lm-mock" aria-label={label}>
      <div className="lm-mock__body" aria-hidden>
        {children}
      </div>
    </figure>
  );
}

function SpacedMock() {
  const mock = tools.spaced.mock;
  return (
    <Mock label={mock.label}>
      <p className="lm-mock__head">{mock.heading}</p>
      <ul className="lm-mock__rows">
        {mock.rows.map(([topic, when], index) => (
          <li key={topic} data-today={index === 0 ? '' : undefined}>
            <span>{topic}</span>
            <span className="lm-mock__when">{when}</span>
          </li>
        ))}
      </ul>
    </Mock>
  );
}

function NotesMock() {
  const mock = tools.notes.mock;
  return (
    <Mock label={mock.label}>
      <p className="lm-mock__head">{mock.heading}</p>
      <ul className="lm-mock__notes">
        {mock.lines.map(([minute, line, marked]) => (
          <li key={minute} data-marked={marked ? '' : undefined}>
            <span className="lm-mock__minute">{minute}</span>
            <span className="lm-mock__line">{line}</span>
            {marked ? (
              <span className="lm-mock__made">
                <Check />
                {mock.made}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </Mock>
  );
}

function SimulatorMock() {
  const mock = tools.simulators.mock;
  return (
    <Mock label={mock.label}>
      <div className="lm-mock__top">
        <p className="lm-mock__head">{mock.heading}</p>
        <p className="lm-mock__timer">
          <Timer />
          <span className="sr-only">{mock.timeLeft}</span>
          {mock.time}
        </p>
      </div>
      <p className="lm-mock__q">{mock.question}</p>
      <ul className="lm-mock__options">
        {mock.options.map((option, index) => (
          <li key={option} data-selected={index === mock.selected ? '' : undefined}>
            {option}
          </li>
        ))}
      </ul>
      <p className="lm-mock__level">
        <Sparkles />
        {mock.level}
        <span className="lm-soon">{text.soonBadge}</span>
      </p>
    </Mock>
  );
}

const TOOLS = [
  { id: 'tool-spaced', copy: tools.spaced, Mock: SpacedMock },
  { id: 'tool-notes', copy: tools.notes, Mock: NotesMock },
  { id: 'tool-simulators', copy: tools.simulators, Mock: SimulatorMock },
] as const;

export function ToolsSection({ examEnabled }: { examEnabled: boolean }) {
  const shown = examEnabled ? TOOLS : TOOLS.filter((tool) => tool.id !== 'tool-simulators');
  const [titleFirst, titleSecond] = text.toolsTitle;
  const [introFirst, introSecond] = text.toolsIntro;
  return (
    <section
      id="herramientas"
      aria-labelledby="herramientas-titulo"
      className="lm-section lm-section--paper lm-section--tools"
    >
      <div className="ld-container">
        <h2 id="herramientas-titulo" className="lm-title lm-title--center">
          {titleFirst} <br className="lm-br" />
          {titleSecond}
        </h2>
        <p className="lm-lead lm-lead--center">
          {introFirst} <br className="lm-br" />
          {introSecond} <strong>{text.toolsIntroStrong}</strong>.
        </p>
        <div className={`lm-tools${shown.length === 2 ? ' lm-tools--two' : ''}`}>
          {shown.map(({ id, copy, Mock: ToolMock }) => (
            <article key={id} className="lm-tool" aria-labelledby={id}>
              <div className="lm-tool__copy">
                <h3 id={id}>{copy.title}</h3>
                <p className="lm-tool__lead">{copy.lead}</p>
                <p>{copy.body}</p>
              </div>
              <ToolMock />
            </article>
          ))}
        </div>
        <p className="lm-note lm-note--tools">{text.mocksNote}</p>
      </div>
    </section>
  );
}
