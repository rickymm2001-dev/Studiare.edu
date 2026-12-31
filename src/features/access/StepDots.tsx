// Los tres pasos de recuperar o crear la contraseña (correo, código y contraseña). Dice en cuál vas, cuáles ya pasaste y
// cuántos faltan. No se toca, solo informa. Lo hecho lleva palomita y el paso actual el pastel de lo elegido, y el
// lector de pantalla lo sabe por aria-current y por el texto oculto, no por el color
import { Check } from 'lucide-react';
import { accessStepsText as text } from '@/i18n/lanes/accessSteps';

export type RecoveryStep = keyof typeof text.names;

const ORDER: readonly RecoveryStep[] = ['email', 'code', 'password'];

export function StepDots({ current }: { current: RecoveryStep }) {
  const at = ORDER.indexOf(current);
  return (
    <ol className="ax-steps" aria-label={text.label}>
      {ORDER.map((step, index) => {
        const done = index < at;
        return (
          <li
            key={step}
            className="ax-step"
            data-done={done || undefined}
            aria-current={index === at ? 'step' : undefined}
          >
            <span className="ax-step__dot" aria-hidden>
              {done ? <Check className="size-3.5" /> : index + 1}
            </span>
            <span className="ax-step__name">
              {text.names[step]}
              {done ? <span className="sr-only"> ({text.done})</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
