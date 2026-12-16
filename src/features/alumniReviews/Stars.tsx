// Estrellas. Las que se leen, y las que se eligen, que son cinco botones de radio de verdad para teclado y lector de
// pantalla, dibujados como estrellas de 48 px que se llenan hasta la elegida o hasta la que está bajo el puntero
import { Star } from 'lucide-react';
import { useState, type Ref } from 'react';
import { alumniLaneText } from '@/i18n/lanes/alumniReviews';
import { cn } from '@/ui/cn';

const VALUES = [1, 2, 3, 4, 5] as const;

export function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={alumniLaneText.rating(rating)} className="inline-flex gap-0.5">
      {VALUES.map((value) => (
        <Star
          key={value}
          aria-hidden
          strokeWidth={1.25}
          className={cn('size-4', value <= rating ? 'fill-star text-warning' : 'text-line-strong')}
        />
      ))}
    </span>
  );
}

export function StarPicker({
  name,
  value,
  onChange,
  invalid,
  firstRef,
}: {
  name: string;
  value: number;
  onChange: (value: number) => void;
  invalid: boolean;
  firstRef: Ref<HTMLInputElement>;
}) {
  const [over, setOver] = useState(0);
  const shown = over || value;
  return (
    <div
      className="-ms-1.5 flex items-center"
      onPointerLeave={() => {
        setOver(0);
      }}
    >
      {VALUES.map((star) => (
        <label
          key={star}
          className="relative inline-flex size-12 cursor-pointer items-center justify-center rounded-md has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus"
          onPointerEnter={(event) => {
            // En pantalla táctil no hay puntero encima, y se quedaría pintada la última que se tocó
            if (event.pointerType === 'mouse') setOver(star);
          }}
        >
          <input
            ref={star === 1 ? firstRef : undefined}
            type="radio"
            name={name}
            value={star}
            checked={value === star}
            aria-label={alumniLaneText.rating(star)}
            aria-invalid={invalid ? true : undefined}
            className="sr-only"
            onChange={() => {
              onChange(star);
            }}
          />
          <Star
            aria-hidden
            strokeWidth={1.25}
            className={cn(
              'size-9 transition-colors duration-150',
              star <= shown ? 'fill-star text-warning' : 'text-line-strong',
            )}
          />
        </label>
      ))}
    </div>
  );
}
