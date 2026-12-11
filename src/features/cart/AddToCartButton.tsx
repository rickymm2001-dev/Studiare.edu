// Botón de la ficha de un curso para juntarlo con otros en el carrito, junto a la compra directa. Ya en el carrito, el
// botón pasa a ser el enlace Ver carrito. Solo guarda el id de producto en este dispositivo, sin pedir nada a la nube,
// así que funciona también sin sesión
import { ShoppingCart } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { addToCart, CART_MAX_LINES } from '@/data/commerce/cartStore';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { useCartIds } from './useCart';

const text = t.lanes.cart.add;

export function AddToCartButton({ productId, title }: { productId: string; title: string }) {
  const inCart = useCartIds().includes(productId.toLowerCase());
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const movedFocus = useRef(false);

  // Al agregar, el botón se vuelve enlace. El foco pasa al enlace nuevo para no perderse
  useEffect(() => {
    if (inCart && movedFocus.current) {
      movedFocus.current = false;
      link.current?.focus();
    }
  }, [inCart]);

  const add = () => {
    const result = addToCart(productId);
    if (result === 'added') {
      movedFocus.current = true;
      setNote({ kind: 'ok', text: text.added(title) });
    } else if (result === 'full') {
      setNote({ kind: 'error', text: text.full(CART_MAX_LINES) });
    } else if (result === 'invalid') {
      setNote({ kind: 'error', text: text.invalid });
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {inCart ? (
        <Button asChild variant="secondary">
          <Link ref={link} to={t.lanes.cart.paths.cart}>
            <ShoppingCart aria-hidden />
            {text.inCart}
          </Link>
        </Button>
      ) : (
        <Button type="button" variant="secondary" onClick={add}>
          <ShoppingCart aria-hidden />
          {text.add}
        </Button>
      )}
      <p
        role={note?.kind === 'error' ? 'alert' : 'status'}
        className={note?.kind === 'error' ? 'm-0 text-sm text-danger' : 'sr-only'}
      >
        {note?.text}
      </p>
    </div>
  );
}
