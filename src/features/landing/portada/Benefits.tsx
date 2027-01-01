// La tira de compra y acceso. Los meses de acceso salen de las ofertas del catálogo y el curso próximo, de lo que anuncia el
// servidor. La regla de devolución es la misma frase del carrito y su detalle vive en /devoluciones
import {
  CalendarClock,
  CalendarDays,
  CreditCard,
  Layers,
  MessageCircle,
  Undo2,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LEGAL_REFUNDS_PATH } from '@/app/routes/legal';
import type { StoreCatalog } from '@/data/catalog/storeCatalog';
import type { UpcomingCourse } from '@/data/waitlist/waitlist';
import { waitlistPath } from '@/features/waitlist/waitlistPath';
import { landingLaneText } from '@/i18n/lanes/landing';
import { sharedAccessMonths } from '../landingData';

const text = landingLaneText.pregrado.benefits;

function Benefit({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="po-benefits__item">
      {icon}
      <div>
        <h3 className="po-h3">{title}</h3>
        <p className="po-text">{children}</p>
      </div>
    </li>
  );
}

export function Benefits({
  catalog,
  upcoming,
}: {
  catalog: StoreCatalog | null;
  upcoming: readonly UpcomingCourse[];
}) {
  const months = sharedAccessMonths(catalog);
  const [soon] = upcoming;
  return (
    <ul aria-label={text.label} className="po-benefits">
      <Benefit icon={<Layers aria-hidden />} title={text.level.title}>
        {text.level.text}
      </Benefit>
      <Benefit icon={<CreditCard aria-hidden />} title={text.payment.title}>
        {text.payment.text}
      </Benefit>
      <Benefit
        icon={<CalendarDays aria-hidden />}
        title={months === null ? text.access.titleByCourse : text.access.title(months)}
      >
        {months === null ? text.access.textByCourse : text.access.text}
      </Benefit>
      <Benefit icon={<MessageCircle aria-hidden />} title={text.support.title}>
        {text.support.text}
      </Benefit>
      <Benefit icon={<Undo2 aria-hidden />} title={text.refund.title}>
        {text.refund.text}{' '}
        <Link to={LEGAL_REFUNDS_PATH} className="po-link">
          {text.refund.link}
        </Link>
      </Benefit>
      {soon ? (
        <Benefit icon={<CalendarClock aria-hidden />} title={text.soon.title(soon.title)}>
          {text.soon.text}{' '}
          <Link to={waitlistPath(soon.slug)} className="po-link">
            {text.soon.link}
          </Link>
        </Benefit>
      ) : null}
    </ul>
  );
}
