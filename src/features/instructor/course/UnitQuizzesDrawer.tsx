// Los cuestionarios de una unidad, en un cajón a la derecha. Al cerrarlo se va lo de adentro, así que si queda una pregunta a
// medias pregunta antes
import { ListChecks } from 'lucide-react';
import { useState } from 'react';
import type { InstructorApi } from '@/data/instructor/api';
import { ConfirmDialog } from '@/ui/components/dialog';
import { SideDrawer } from '@/ui/components/side-drawer';
import { QuizSection } from '../QuizSection';
import { text } from '../instructorState';
import { UnsavedScope } from '../unsavedChanges';

const copy = text.subject;

export function UnitQuizzesDrawer({
  api,
  unit,
  onClose,
}: {
  api: InstructorApi;
  /** null con el cajón cerrado */
  unit: { id: string; title: string } | null;
  onClose: () => void;
}) {
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      <SideDrawer
        open={unit !== null}
        onClose={() => {
          if (dirty) setLeaving(true);
          else onClose();
        }}
        title={unit?.title ?? ''}
        hint={copy.blockQuizzes}
        icon={ListChecks}
        closeLabel={copy.closeQuizzes}
        size="wide"
      >
        {unit ? (
          <UnsavedScope onChange={setDirty}>
            <div role="group" aria-label={copy.blockQuizzesFor(unit.title)}>
              <QuizSection api={api} scope="block" scopeId={unit.id} />
            </div>
          </UnsavedScope>
        ) : null}
      </SideDrawer>
      <ConfirmDialog
        open={leaving}
        danger
        title={text.unsaved.title}
        body={text.unsaved.body}
        confirmLabel={text.unsaved.leave}
        cancelLabel={text.unsaved.stay}
        onCancel={() => {
          setLeaving(false);
        }}
        onConfirm={() => {
          setLeaving(false);
          setDirty(false);
          onClose();
        }}
      />
    </>
  );
}
