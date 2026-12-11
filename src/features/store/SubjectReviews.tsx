// Reseñas de la materia en su ficha de la tienda (G3). Promedio, conteo y lista de lo que dejaron los alumnos con
// acceso. Quien tiene acceso vigente ve además el formulario para dejar o editar la suya. Sin reseñas y sin permiso de
// reseñar, la sección no se pinta. La ficha solo la monta con la bandera courseReviews prendida, así apagada no se
// pide nada a la nube. La base decide quién puede reseñar, el formulario solo se esconde para quien no puede
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { MyReviewResult, PublicReview, PublicReviewsResult } from '@/data/catalog/reviews';
import { REVIEW_BODY_MAX } from '@/data/catalog/reviews';
import { longDate } from '@/features/billing/planState';
import { contentLaneText } from '@/i18n/lanes/content';
import { Button } from '@/ui/components/button';
import { TextAreaField } from '@/ui/components/field';
import {
  defaultLoadMyReview,
  defaultLoadPublicReviews,
  defaultSaveReview,
  type LoadMyReview,
  type LoadPublicReviews,
  type SaveReview,
} from './loaders';
import { useLoaded } from './useLoaded';

const text = contentLaneText.reviews;

export interface SubjectReviewsProps {
  subjectId: string;
  loadReviews?: LoadPublicReviews;
  loadMine?: LoadMyReview;
  save?: SaveReview;
  /** En la pestaña Reseñas de la ficha. Sin reseñas dice que todavía no hay, y un fallo de lectura se avisa con reintento */
  showEmpty?: boolean;
}

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={text.ratingLabel(rating)} className="text-warning">
      {'★'.repeat(rating)}
      <span className="text-fg-muted">{'☆'.repeat(5 - rating)}</span>
    </span>
  );
}

function ReviewItem({ review }: { review: PublicReview }) {
  return (
    <li className="flex flex-col gap-1 rounded-md border border-line p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars rating={review.rating} />
        <span className="font-semibold text-fg">{review.displayName}</span>
        <span className="text-sm text-fg-muted">{longDate(review.updatedAt)}</span>
      </div>
      {review.body ? <p className="whitespace-pre-line text-fg">{review.body}</p> : null}
    </li>
  );
}

interface FormProps {
  subjectId: string;
  initialRating: number | null;
  initialBody: string;
  save: SaveReview;
  onStart: () => void;
  onSaved: () => void;
}

function ReviewForm({ subjectId, initialRating, initialBody, save, onStart, onSaved }: FormProps) {
  const [rating, setRating] = useState<number | null>(initialRating);
  const [body, setBody] = useState(initialBody);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groupId = useId();
  const editing = initialRating !== null;

  const submit = async () => {
    onStart();
    if (rating === null) {
      setError(text.pickRating);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await save(subjectId, rating, body.trim());
    setBusy(false);
    if (!result.ok) {
      setError(text.failures[result.reason]);
      return;
    }
    onSaved();
  };

  return (
    <form
      aria-labelledby={`${groupId}-titulo`}
      className="flex flex-col gap-3 rounded-md border border-line p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div>
        <h3 id={`${groupId}-titulo`} className="text-base font-bold text-fg">
          {editing ? text.formTitleEdit : text.formTitle}
        </h3>
        <p className="text-sm text-fg-muted">{text.formIntro}</p>
      </div>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 font-semibold text-fg">{text.ratingLegend}</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((value) => (
            <label
              key={value}
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-md border-[1.5px] border-line-strong px-3 font-semibold text-fg has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-fg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus"
            >
              <input
                type="radio"
                name={`${groupId}-calificacion`}
                value={value}
                checked={rating === value}
                onChange={() => {
                  setRating(value);
                }}
                className="sr-only"
              />
              <span aria-hidden>★</span>
              {text.ratingOption(value)}
            </label>
          ))}
        </div>
      </fieldset>
      <TextAreaField
        label={text.bodyLabel}
        hint={text.bodyHint(Math.max(REVIEW_BODY_MAX - body.length, 0))}
        value={body}
        maxLength={REVIEW_BODY_MAX}
        onChange={(event) => {
          setBody(event.target.value);
        }}
      />
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={busy} className="self-start">
        {busy ? text.saving : editing ? text.submitEdit : text.submit}
      </Button>
    </form>
  );
}

interface Loaded {
  reviews: PublicReviewsResult;
  mine: MyReviewResult | { ok: false };
}

export function SubjectReviews({
  subjectId,
  loadReviews = defaultLoadPublicReviews,
  loadMine = defaultLoadMyReview,
  save = defaultSaveReview,
  showEmpty = false,
}: SubjectReviewsProps) {
  const headingId = useId();
  const load = useCallback(async () => {
    const [reviews, mine] = await Promise.all([
      loadReviews(subjectId),
      // Sin sesión o desde otro dispositivo no hay formulario, y las reseñas se leen igual
      loadMine(subjectId).catch(() => ({ ok: false as const })),
    ]);
    return { reviews, mine };
  }, [loadReviews, loadMine, subjectId]);
  const { state, retry } = useLoaded(load);
  const [saved, setSaved] = useState(false);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  // Mientras se vuelve a leer después de guardar se sigue pintando lo último que se leyó. Así la sección y el
  // formulario no se desmontan, y el foco y el aviso se quedan donde estaban
  const [last, setLast] = useState<Loaded | null>(null);
  if (state.status === 'ready' && state.value !== last) setLast(state.value);
  const value = state.status === 'ready' ? state.value : last;
  // Después de guardar el foco pasa al aviso, que sigue en el mismo lugar del árbol
  useEffect(() => {
    if (saved) noticeRef.current?.focus();
  }, [saved]);

  const reviews = value?.reviews.ok ? value.reviews.reviews : null;
  const mine = value?.mine.ok ? value.mine.review : null;
  const formReview = mine?.canReview === true ? mine : null;
  const showSection = reviews !== null || formReview !== null;

  // La región de aviso siempre está montada y en el mismo lugar, así el lector de pantalla anuncia el texto
  // cuando aparece
  const notice = (
    <p
      ref={noticeRef}
      role="status"
      tabIndex={-1}
      className="text-sm font-semibold text-fg focus:outline-none"
    >
      {saved ? text.saved : null}
    </p>
  );

  return (
    <>
      {showSection ? (
        <section aria-labelledby={headingId} className="flex flex-col gap-4">
          <h2 id={headingId} className="text-lg font-bold text-fg">
            {text.title}
          </h2>
          {reviews ? (
            <>
              <p className="font-semibold text-fg">
                {text.summary(reviews.average, reviews.count)}
              </p>
              <ul aria-label={text.listLabel} className="m-0 flex list-none flex-col gap-2 p-0">
                {reviews.reviews.map((review, index) => (
                  <ReviewItem key={`${review.updatedAt}-${String(index)}`} review={review} />
                ))}
              </ul>
              {reviews.count > reviews.reviews.length ? (
                <p className="text-sm text-fg-muted">
                  {text.onlyLatest(reviews.reviews.length, reviews.count)}
                </p>
              ) : null}
            </>
          ) : null}
          {formReview ? (
            <ReviewForm
              // Al guardar se vuelve a leer y el formulario se arma otra vez con lo guardado
              key={`${String(formReview.rating)}-${formReview.body}`}
              subjectId={subjectId}
              initialRating={formReview.rating}
              initialBody={formReview.body}
              save={save}
              onStart={() => {
                setSaved(false);
              }}
              onSaved={() => {
                setSaved(true);
                retry();
              }}
            />
          ) : null}
        </section>
      ) : null}
      {showEmpty && value !== null && !showSection ? (
        value.reviews.ok ? (
          <p className="m-0 text-sm text-fg-muted">{text.empty}</p>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p role="alert" className="m-0 text-sm text-danger">
              {text.loadFailed}
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={retry}>
              {text.retry}
            </Button>
          </div>
        )
      ) : null}
      {notice}
    </>
  );
}
