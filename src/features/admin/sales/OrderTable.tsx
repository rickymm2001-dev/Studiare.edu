// La tabla de compras, con sus filtros arriba y sus páginas abajo. El renglón abre el detalle en un cajón
import { Receipt } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import type { AdminOrder } from '@/data/admin/courses/courseAdminApi';
import { formatMxn } from '@/data/admin/courses/money';
import type { OrderSearchApi } from '@/data/admin/orders/types';
import { Badge } from '@/ui/components/badge';
import { DataTable, type DataColumn } from '@/ui/components/data-table';
import { WIDE_TABLE_QUERY } from '@/ui/components/result-table';
import { SideDrawer } from '@/ui/components/side-drawer';
import { useMediaQuery } from '@/ui/hooks/use-media-query';
import { OrderDetailPanel, type RefundOrder } from '../OrderDetail';
import { text } from '../courseAdminState';
import { showDate } from '../courseAdminDates';
import { orderAmount, orderStatus, paidWithCredits } from './orderStatus';
import { PhoneRow, RowOpener, TwoLines } from './RowParts';
import { openerOf, useLeavingDrawer } from './useLeavingDrawer';

const copy = text.orders;
/** Con el menú a la izquierda, antes de este ancho no caben las seis columnas y la forma de pago va bajo la fecha */
const METHOD_COLUMN_QUERY = '(min-width: 72rem)';

const methodText = (method: string | null): string =>
  method ? ((copy.methods as Record<string, string>)[method] ?? method) : copy.noMethod;

/** Una compra pagada en la que los créditos cubrieron todo no pasó por ninguna pasarela */
const orderMethod = (order: AdminOrder) =>
  paidWithCredits(order) ? copy.creditsMethod : methodText(order.method);

const kindText = (order: AdminOrder): string =>
  (copy.kinds as Record<string, string>)[order.kind] ?? order.kind;

function Status({ order }: { order: AdminOrder }) {
  const status = orderStatus(order);
  return (
    <span className="flex flex-wrap gap-1">
      <Badge variant={status.variant}>{status.label}</Badge>
      {order.incidentCount > 0 ? (
        <Badge variant="warning">{copy.incidents(order.incidentCount)}</Badge>
      ) : null}
    </span>
  );
}

export function OrderTable({
  caption,
  rows,
  loadDetail,
  refundOrder,
  toolbar,
  footer,
  empty = null,
}: {
  caption: string;
  rows: readonly AdminOrder[];
  loadDetail: OrderSearchApi['detail'];
  refundOrder?: RefundOrder | undefined;
  toolbar?: ReactNode;
  footer?: ReactNode;
  empty?: ReactNode;
}) {
  const wide = useMediaQuery(WIDE_TABLE_QUERY);
  const roomy = useMediaQuery(METHOD_COLUMN_QUERY);
  const box = useRef<HTMLDivElement>(null);
  const { value: open, open: show, close, onCloseAutoFocus } = useLeavingDrawer<AdminOrder>();
  const openRow = (order: AdminOrder) => {
    const from = openerOf(box.current, order.id);
    if (from) show(order, from);
  };
  const opener = (order: AdminOrder) => (
    <RowOpener
      id={order.id}
      stretched={!wide}
      label={copy.detail.openFor(order.title ?? '—', order.alias ?? order.email ?? '—')}
      onOpen={() => {
        openRow(order);
      }}
    >
      {order.title ?? '—'}
    </RowOpener>
  );
  const columns: readonly DataColumn<AdminOrder>[] = wide
    ? [
        {
          id: 'product',
          header: copy.colProduct,
          className: 'min-w-36',
          cell: (order) => (
            <span className="flex min-w-0 flex-col items-start">
              {opener(order)}
              <span className="text-sm">{kindText(order)}</span>
            </span>
          ),
        },
        {
          id: 'student',
          header: copy.colStudent,
          cell: (order) => <TwoLines top={order.alias ?? '—'} below={order.email} />,
        },
        {
          id: 'date',
          header: copy.colDate,
          className: 'whitespace-nowrap tabular-nums',
          cell: (order) =>
            roomy ? (
              showDate(order.createdAt)
            ) : (
              <span className="flex flex-col">
                {showDate(order.createdAt)}
                <span className="text-sm">{orderMethod(order)}</span>
              </span>
            ),
        },
        {
          id: 'amount',
          header: copy.colAmount,
          align: 'right',
          className: 'tabular-nums',
          cell: (order) => (
            <>
              <span className="font-semibold text-fg">{orderAmount(order)}</span>
              {order.creditsAppliedMxn > 0 ? (
                <span className="block text-sm">
                  {copy.listPrice(formatMxn(order.listPriceMxn))}.{' '}
                  {copy.credits(formatMxn(order.creditsAppliedMxn))}
                </span>
              ) : null}
            </>
          ),
        },
        ...(roomy
          ? [
              {
                id: 'method',
                header: copy.colMethod,
                className: 'whitespace-nowrap',
                cell: orderMethod,
              },
            ]
          : []),
        { id: 'status', header: copy.colStatus, cell: (order) => <Status order={order} /> },
      ]
    : [
        {
          id: 'product',
          header: copy.colProduct,
          title: true,
          cell: (order) => (
            <PhoneRow
              title={opener(order)}
              amount={orderAmount(order)}
              meta={`${order.alias ?? order.email ?? '—'} · ${showDate(order.createdAt)}`}
              status={<Status order={order} />}
            />
          ),
        },
      ];
  return (
    <div ref={box}>
      <DataTable
        caption={caption}
        rows={rows}
        rowKey={(order) => order.id}
        columns={columns}
        from={WIDE_TABLE_QUERY}
        selected={open?.id ?? null}
        {...(wide ? { onOpen: openRow } : {})}
        toolbar={toolbar}
        footer={footer}
        empty={empty}
      />
      <SideDrawer
        open={open !== null}
        onClose={close}
        onCloseAutoFocus={onCloseAutoFocus}
        icon={Receipt}
        title={copy.detail.title}
        hint={open?.title ?? null}
        closeLabel={copy.detail.close}
      >
        {open ? (
          <OrderDetailPanel order={open} load={loadDetail} refundOrder={refundOrder} />
        ) : null}
      </SideDrawer>
    </div>
  );
}
