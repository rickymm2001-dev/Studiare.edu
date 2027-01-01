// Crear un apunte en pregrado, en un cajón que no quita la lista de la vista. Pide la materia, que es su carpeta, y el
// título. El mazo y la plantilla van plegados porque casi nunca se cambian. Con el título vacío se llama como la materia y
// la fecha. Al crearlo se abre con el cursor en la primera línea en blanco
import { NotebookPen } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { track } from '@/data/analytics/catalog';
import { useDataApi } from '@/data/context';
import { newId } from '@/data/ids';
import type { Deck } from '@/data/schemas/decks';
import { createOutline } from '@/data/usecases/outlines';
import { firstBlankLine, FREE_SUBJECT_MAX_LENGTH, nodesFromTemplate } from '@/engines/outline';
import { t } from '@/i18n/es-MX';
import { outlinesViewText } from '@/i18n/lanes/outlinesView';
import { Button } from '@/ui/components/button';
import { Disclosure } from '@/ui/components/disclosure';
import { SelectField, TextField } from '@/ui/components/field';
import { SegmentedControl } from '@/ui/components/segmented';
import { SideDrawer } from '@/ui/components/side-drawer';
import type { ReadySession } from '../shared/RequireSession';
import { outlineHref, ownDeckOptions } from './outlineNav';
import { templateKeys, type TemplateKey } from './templateKeys';

const text = outlinesViewText.drawer;

export function NewOutlineDrawer({
  session,
  decks,
  suggestions,
  subjectName,
  onClose,
}: {
  session: ReadySession;
  decks: readonly Deck[];
  /** Materias que el alumno ya usó */
  suggestions: readonly string[];
  /** La carpeta que estaba abierta, para empezar en ella */
  subjectName: string;
  onClose: () => void;
}) {
  const api = useDataApi();
  const navigate = useNavigate();
  const form = t.outlines.form;
  const formId = useId();
  const [subject, setSubject] = useState(subjectName);
  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [template, setTemplate] = useState<TemplateKey>('class');
  const [deckId, setDeckId] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const deckOptions = useMemo(
    () => [{ value: '', label: form.deckAutomatic }, ...ownDeckOptions(decks, session.user.id)],
    [decks, session.user.id, form.deckAutomatic],
  );

  const create = async () => {
    const name = subject.trim();
    const date = new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
    const finalTitle = title.trim() || (name === '' ? '' : form.classTitle(name, date));
    if (finalTitle === '') {
      setTitleError(text.nothingWritten);
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      const outline = await createOutline(api, session.user, {
        title: finalTitle,
        ...(deckId === '' ? {} : { deckId }),
        subject: name === '' ? null : { kind: 'free', name },
        nodes: nodesFromTemplate(t.outlines.templateLines[template], newId),
      });
      // Medición de uso (B15, 1.5). Solo la plantilla y si es modo clase, nunca el título ni la materia
      track('outline_created', { template, class_mode: false });
      void navigate(outlineHref(outline.id, { line: firstBlankLine(outline.nodes) }));
    } catch {
      setProblem(t.outlines.createFailed);
      setBusy(false);
    }
  };

  return (
    <SideDrawer
      open
      onClose={onClose}
      title={outlinesViewText.newOutline}
      icon={NotebookPen}
      closeLabel={text.close}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {text.cancel}
          </Button>
          <Button type="submit" form={formId} disabled={busy}>
            {busy ? t.outlines.creating : t.outlines.create}
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <TextField
          label={t.outlines.subject.freeName}
          hint={text.subjectHint}
          value={subject}
          maxLength={FREE_SUBJECT_MAX_LENGTH}
          placeholder={t.outlines.subject.freePlaceholder}
          list={suggestions.length > 0 ? `${formId}-materias` : undefined}
          onChange={(event) => {
            setSubject(event.target.value);
            setTitleError(null);
          }}
        />
        {suggestions.length > 0 ? (
          <datalist id={`${formId}-materias`}>
            {suggestions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        ) : null}
        <TextField
          label={t.outlines.editor.titleLabel}
          hint={form.classTitleHint}
          value={title}
          maxLength={120}
          error={titleError}
          onChange={(event) => {
            setTitle(event.target.value);
            setTitleError(null);
          }}
        />
        <Disclosure title={text.options} summary={form.templates[template]}>
          <SegmentedControl
            label={form.template}
            value={template}
            options={templateKeys().map((key) => ({ value: key, label: form.templates[key] }))}
            onChange={setTemplate}
          />
          <SelectField
            label={form.deck}
            value={deckId}
            options={deckOptions}
            onChange={(event) => {
              setDeckId(event.target.value);
            }}
          />
        </Disclosure>
        {problem ? (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        ) : null}
      </form>
    </SideDrawer>
  );
}
