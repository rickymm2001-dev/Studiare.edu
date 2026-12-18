// Mi página de citas (D1). La dirección https de su página de agenda. La base valida la forma y la guarda en su
// perfil de instructor. Vacía la quita
import { useState, type SyntheticEvent } from 'react';
import { instructorApi, type InstructorApi } from '@/data/instructor/api';
import { useRecount } from '@/features/shared/panels/panelStatus';
import { Button } from '@/ui/components/button';
import { TextField } from '@/ui/components/field';
import { ActionNote, Loaded, Panel } from './InstructorShared';
import { report, text, useActionNote, useInstructorLoad } from './instructorState';
import { useUnsavedChanges } from './useUnsavedChanges';

const copy = text.booking;

export function BookingScreen({ api = instructorApi }: { api?: InstructorApi }) {
  const current = useInstructorLoad(() => api.getBookingUrl(), 'booking');
  return (
    <Panel title={copy.title} description={copy.description}>
      <Loaded state={current.state} reload={current.reload} label={copy.loadingLabel}>
        {(url) => <BookingForm api={api} initial={url} />}
      </Loaded>
    </Panel>
  );
}

function BookingForm({ api, initial }: { api: InstructorApi; initial: string }) {
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const { note, setNote } = useActionNote();
  const recount = useRecount();
  useUnsavedChanges(value.trim() !== saved);

  const save = async (event: SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await api.setBookingUrl(value.trim());
    setBusy(false);
    if (report(setNote, result, value.trim() === '' ? copy.removed : copy.saved) && result.ok) {
      setSaved(result.value);
      setValue(result.value);
      recount();
    }
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => void save(event)}>
      <ActionNote note={note} />
      <TextField
        type="url"
        label={copy.urlLabel}
        hint={copy.urlHint}
        value={value}
        maxLength={300}
        onChange={(event) => {
          setValue(event.target.value);
        }}
      />
      {saved === '' ? (
        <p className="text-sm text-fg-muted">{copy.none}</p>
      ) : (
        <p className="text-sm text-fg-muted">
          {copy.current}{' '}
          <a className="underline" href={saved} target="_blank" rel="noopener noreferrer">
            {saved}
          </a>
        </p>
      )}
      <div>
        <Button type="submit" disabled={busy || value.trim() === saved}>
          {busy ? text.saving : copy.saveButton}
        </Button>
      </div>
    </form>
  );
}
