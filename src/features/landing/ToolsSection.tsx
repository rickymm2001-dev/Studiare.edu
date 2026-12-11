// Las tres herramientas de estudio, en bloques amplios que se alternan. Cada uno lleva su texto y una mini maqueta
// hecha en HTML y CSS, con datos de ejemplo y la leyenda de ilustración visible. No promete calificaciones. El
// simulador con IA de Max va marcado como próximamente. El texto vive en src/i18n/lanes/landing.ts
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
      <figcaption className="lm-note">{text.mockNote}</figcaption>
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
      <div className="lm-mock__flash">
        <p>{mock.question}</p>
        <span className="lm-stage__pill">{mock.reveal}</span>
      </div>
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
            <span>{line}</span>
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

export function ToolsSection() {
  return (
    <section
      id="herramientas"
      aria-labelledby="herramientas-titulo"
      className="lm-section lm-section--paper"
    >
      <div className="ld-container">
        <h2 id="herramientas-titulo" className="lm-title">
          {text.toolsTitle}
        </h2>
        <p className="lm-lead">{text.toolsIntro}</p>
        <div className="lm-tools">
          <article className="lm-tool" aria-labelledby="tool-spaced">
            <div className="lm-tool__copy">
              <h3 id="tool-spaced">{tools.spaced.title}</h3>
              <p className="lm-tool__lead">{tools.spaced.lead}</p>
              <p>{tools.spaced.body}</p>
            </div>
            <SpacedMock />
          </article>
          <article className="lm-tool" aria-labelledby="tool-notes">
            <div className="lm-tool__copy">
              <h3 id="tool-notes">{tools.notes.title}</h3>
              <p className="lm-tool__lead">{tools.notes.lead}</p>
              <p>{tools.notes.body}</p>
            </div>
            <NotesMock />
          </article>
          <article className="lm-tool" aria-labelledby="tool-simulators">
            <div className="lm-tool__copy">
              <h3 id="tool-simulators">{tools.simulators.title}</h3>
              <p className="lm-tool__lead">{tools.simulators.lead}</p>
              <p>{tools.simulators.body}</p>
              <p className="lm-tool__ai">
                <span className="lm-soon">{text.soonBadge}</span>
                {tools.simulators.ai}
              </p>
            </div>
            <SimulatorMock />
          </article>
        </div>
      </div>
    </section>
  );
}
