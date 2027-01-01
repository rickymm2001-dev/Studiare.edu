// Los campos del nombre, la descripción y la duración de una clase. Guardar lo pone quien los usa
import type { Ref } from 'react';
import { TextAreaField, TextField } from '@/ui/components/field';
import { text } from '../instructorState';
import { LESSON_TITLE_MAX } from '../lessonLimits';
import type { LessonDraft } from './useLessonData';

const copy = text.lesson;

export function LessonDataFields({
  draft,
  titleRef,
}: {
  draft: LessonDraft;
  /** Para llevar el foco al nombre */
  titleRef?: Ref<HTMLInputElement>;
}) {
  return (
    <>
      <TextField
        ref={titleRef}
        label={copy.titleLabel}
        value={draft.title}
        error={draft.titleError ?? undefined}
        maxLength={LESSON_TITLE_MAX}
        onChange={(event) => {
          draft.setTitle(event.target.value);
        }}
      />
      <TextAreaField
        label={text.descriptionLabel}
        value={draft.description}
        rows={4}
        maxLength={2000}
        onChange={(event) => {
          draft.setDescription(event.target.value);
        }}
      />
      <TextField
        label={copy.minutesLabel}
        hint={copy.minutesHint}
        inputMode="numeric"
        value={draft.minutes}
        error={draft.minutesError ?? undefined}
        onChange={(event) => {
          draft.setMinutes(event.target.value);
        }}
      />
    </>
  );
}
