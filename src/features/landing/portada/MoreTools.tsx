// Más herramientas. Una fila que pasa sola y se detiene con el puntero, con el foco o con su botón
import { CalendarCheck, Link2, MessageCircleQuestion, Search, Timer } from 'lucide-react';
import { landingLaneText } from '@/i18n/lanes/landing';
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

export function MoreTools() {
  return (
    <section aria-labelledby="mas-titulo" className="po-more">
      <SectionHead id="mas-titulo" title={text.title} level={3} />
      <ul aria-label={text.listLabel} className="po-more__track">
        {TOOLS.map(([key, Icon]) => (
          <li key={key} className="po-card po-more__item">
            <Icon aria-hidden />
            <h4 className="po-h3">{text.items[key].title}</h4>
            <p className="po-text">{text.items[key].text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
