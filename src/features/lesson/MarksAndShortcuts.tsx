// Las marcas y los atajos de los apuntes de la clase, uno junto al otro, en la burbuja de ayuda de sus dos vistas. Ricardo anotó
// que la leyenda de marcas sola no se entendía (lámina 11), así que cada una trae un ejemplo y lo que hace. Los ejemplos son
// datos de primer semestre que nadie discute, como la nefrona. Sin teclado los atajos no se enseñan
import { Link } from 'react-router';
import { lessonLaneText } from '@/i18n/lanes/lesson';
import { lessonStudyPanelText } from '@/i18n/lanes/lessonStudyPanel';
import { guideHref } from '../outlines/outlineNav';
import { ShortcutList } from './ShortcutList';

const help = lessonStudyPanelText.help;
const marks = lessonLaneText.notes.marksHelp;

const HEADING = 'text-sm font-semibold text-heading';

function Rows({ title, rows }: { title: string; rows: readonly (typeof marks.rows)[number][] }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className={HEADING}>{title}</h3>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2 text-sm">
        {rows.map((row) => (
          <div key={row.mark} className="contents">
            <dt className="font-mono font-semibold text-primary-ink">{row.mark}</dt>
            <dd className="flex min-w-0 flex-col">
              <span className="font-semibold text-fg">{row.what}</span>
              <span className="wrap-anywhere text-fg">{row.example}</span>
              <span className="text-fg-muted">{row.result}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function MarksAndShortcuts() {
  return (
    <>
      <p className="text-sm text-fg-muted">{marks.intro}</p>
      <div className="grid gap-x-6 gap-y-4 [@media(hover:hover)_and_(pointer:fine)]:sm:grid-cols-2">
        <Rows title={marks.cardsTitle} rows={marks.rows.slice(0, marks.cardRows)} />
        <div className="flex flex-col gap-4">
          <Rows title={marks.notesTitle} rows={marks.rows.slice(marks.cardRows)} />
          <ShortcutList className="gap-2">
            <h3 className={HEADING}>{help.shortcutsTitle}</h3>
          </ShortcutList>
        </div>
      </div>
      {/* En otra pestaña, para no perder el video ni la nota a medias */}
      <Link
        to={guideHref()}
        target="_blank"
        rel="noopener"
        className="inline-flex min-h-touch items-center self-start text-sm font-semibold text-primary-ink underline underline-offset-4 lg:min-h-8 pointer-coarse:min-h-touch"
      >
        {help.guide}
        <span className="sr-only">, {help.newTab}</span>
      </Link>
    </>
  );
}
