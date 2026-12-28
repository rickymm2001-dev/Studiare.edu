// Mis compras en una sola lista. Junta las órdenes de my_orders con las compras con carrito de my_checkouts para que
// cada compra salga una vez, con lo que se compró. Función pura, sin red. Los montos son los del servidor, aquí no se
// suma ni se descuenta nada.
//
// Una compra con carrito y sus órdenes nacen en la misma transacción, así que comparten el instante en que se crearon.
// my_orders no trae a qué carrito pertenece cada orden y my_checkouts no trae qué se compró, y por ese instante se
// unen. Si las compras con carrito no se pudieron leer, cada orden sale como una compra suelta, igual que antes
//
// La billetera (Apple Pay o Google Pay) llega aparte, por el id de la compra del carrito o de la orden, porque Stripe la
// cobra como tarjeta y method dice card. Sin ella la compra sigue diciendo Tarjeta
import {
  isAwaitingPayment,
  upcomingDue,
  type MyOrder,
  type PaymentWait,
} from '@/data/catalog/myCourses';
import type { OrderMethod, OrderStatus, ProductKind } from '@/data/schemas/commerce';
import type { MyCheckout } from './myCheckouts';
import type { PaymentWallet } from './myPurchaseWallets';

/** Lo que el alumno pagó, aunque después se haya devuelto o esté en aclaración con su banco */
const SETTLED: readonly string[] = ['paid', 'refunded', 'disputed'];

/** Si la orden cuenta para el historial. Lo que se quedó a medias, se canceló, falló o venció no cuenta */
export const isShownOrder = (order: PaymentWait, now: Date): boolean =>
  SETTLED.includes(order.status) || isAwaitingPayment(order, now);

/** Una cosa comprada. Una clase, una unidad, un curso o un plan */
export interface PurchaseItem {
  orderId: string;
  productId: string;
  kind: ProductKind;
  title: string | null;
  listPriceMxn: number;
  creditsAppliedMxn: number;
  chargedMxn: number;
  status: OrderStatus;
}

export interface Purchase {
  /** El id del carrito o, en una compra suelta, el de la orden */
  id: string;
  /** cart si se pagó junto con otras cosas en el carrito */
  source: 'order' | 'cart';
  /** Lo que se compró. Vacío solo en un carrito cuyas órdenes no se encontraron */
  items: PurchaseItem[];
  /** Cuántas cosas trae. En un carrito sin órdenes encontradas es lo que dice el carrito */
  itemCount: number;
  /** Lo cobrado, o lo que falta pagar, por toda la compra */
  chargedMxn: number;
  /** El descuento del cupón en un carrito. null si no hubo o no se sabe */
  discountMxn: number | null;
  /** Con qué se pagó. credits si los créditos la cubrieron completa, porque entonces no hubo forma de pago */
  method: OrderMethod | 'credits' | null;
  /** Con method card, si se pagó con Apple Pay o Google Pay. null con la tarjeta directa o si no se sabe */
  wallet: PaymentWallet | null;
  /** El estado de la compra. En un carrito, el de sus órdenes si todas coinciden */
  status: OrderStatus;
  createdAt: string;
  paidAt: string | null;
  /** La fecha límite de pago que sí se puede decir, o null */
  due: string | null;
}

const itemOf = (order: MyOrder): PurchaseItem => ({
  orderId: order.id,
  productId: order.productId,
  kind: order.kind,
  title: order.title,
  listPriceMxn: order.listPriceMxn,
  creditsAppliedMxn: order.creditsAppliedMxn,
  chargedMxn: order.chargedMxn,
  status: order.status,
});

const instant = (iso: string): number | null => {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? null : at;
};

const methodOf = (
  chargedMxn: number,
  paidAt: string | null,
  method: OrderMethod | null,
): Purchase['method'] => (chargedMxn === 0 && paidAt !== null ? 'credits' : method);

/** La billetera solo cuenta en lo que se cobró con tarjeta */
const walletOf = (method: Purchase['method'], wallet: PaymentWallet | undefined) =>
  method === 'card' ? (wallet ?? null) : null;

type Wallets = ReadonlyMap<string, PaymentWallet>;

function single(order: MyOrder, now: Date, wallets: Wallets): Purchase {
  const method = methodOf(order.chargedMxn, order.paidAt, order.method);
  return {
    id: order.id,
    source: 'order',
    items: [itemOf(order)],
    itemCount: 1,
    chargedMxn: order.chargedMxn,
    discountMxn: null,
    method,
    wallet: walletOf(method, wallets.get(order.id)),
    status: order.status,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    due: upcomingDue(order.expiresAt, now),
  };
}

function fromCart(
  cart: MyCheckout,
  children: readonly MyOrder[],
  now: Date,
  wallets: Wallets,
): Purchase {
  const [first] = children;
  const paidAt = cart.paidAt ?? children.find((child) => child.paidAt !== null)?.paidAt ?? null;
  const same = first !== undefined && children.every((child) => child.status === first.status);
  const method = methodOf(cart.chargedMxn, paidAt, cart.method ?? first?.method ?? null);
  const wallet =
    wallets.get(cart.id) ??
    children.map((child) => wallets.get(child.id)).find((found) => found !== undefined);
  return {
    id: cart.id,
    source: 'cart',
    items: children.map(itemOf),
    itemCount: children.length > 0 ? children.length : cart.itemCount,
    chargedMxn: cart.chargedMxn,
    discountMxn: cart.discountMxn > 0 ? cart.discountMxn : null,
    method,
    wallet: walletOf(method, wallet),
    status: same ? first.status : cart.status,
    createdAt: cart.createdAt,
    paidAt,
    due:
      children.map((child) => upcomingDue(child.expiresAt, now)).find((due) => due !== null) ??
      null,
  };
}

/**
 * Las compras del alumno en una sola lista, de la más nueva a la más vieja. Cada orden sale una sola vez, suelta o
 * dentro de su carrito. Un carrito sale si alguna de sus órdenes cuenta para el historial, o si está pagado aunque
 * sus órdenes no se hayan encontrado. checkouts vacío deja cada orden como una compra suelta. wallets trae la billetera
 * de las compras pagadas con Apple Pay o Google Pay, por su id
 */
export function buildPurchases(
  orders: readonly MyOrder[],
  checkouts: readonly MyCheckout[],
  now: Date,
  wallets: ReadonlyMap<string, PaymentWallet> = new Map(),
): Purchase[] {
  const cartAt = new Map<number, MyCheckout>();
  for (const cart of checkouts) {
    const at = instant(cart.createdAt);
    // Dos carritos nunca nacen en el mismo instante. Si pasara, el segundo se queda sin órdenes y no las duplica
    if (at !== null && !cartAt.has(at)) cartAt.set(at, cart);
  }
  const children = new Map<string, MyOrder[]>();
  const loose: MyOrder[] = [];
  for (const order of orders) {
    const at = instant(order.createdAt);
    const cart = at === null ? undefined : cartAt.get(at);
    if (cart === undefined) loose.push(order);
    else children.set(cart.id, [...(children.get(cart.id) ?? []), order]);
  }

  const purchases: Purchase[] = loose
    .filter((order) => isShownOrder(order, now))
    .map((order) => single(order, now, wallets));
  for (const cart of checkouts) {
    const own = children.get(cart.id) ?? [];
    const counts =
      own.length > 0 ? own.some((order) => isShownOrder(order, now)) : cart.status === 'paid';
    if (counts) purchases.push(fromCart(cart, own, now, wallets));
  }
  // El orden es estable. Dos compras del mismo instante quedan como las mandó el servidor
  return purchases.sort((a, b) => (instant(b.createdAt) ?? 0) - (instant(a.createdAt) ?? 0));
}
