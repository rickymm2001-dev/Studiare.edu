// Botón para juntar un producto con otros en el carrito. Lo usan la ficha vieja de un curso, junto a la compra directa,
// y la clase con candado, donde es la forma de comprar la clase sola. Ya en el carrito, el botón pasa a ser el enlace
// Ver carrito y debajo dice que está en tu carrito, con Quitar para sacarlo sin ir al carrito. Solo guarda el id de
// producto en este dispositivo, sin pedir nada a la nube, así que funciona también sin sesión
import { Check, ShoppingCart } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { addToCart, CART_MAX_LINES, removeFromCart } from '@/data/commerce/cartStore';
import { t } from '@/i18n/es-MX';
import { Button } from '@/ui/components/button';
import { useCartIds } from './useCart';

const text = t.lanes.cart.add;
const screenText = t.lanes.cart.screen;

export function AddToCartButton({
  productId,
  title,
  variant = 'secondary',
}: {
  productId: string;
  title: string;
  /** Junto a la compra directa va como secundario. Donde es la única forma de comprar va como principal */
  variant?: 'primary' | 'secondary';
}) {
  const inCart = useCartIds().includes(productId.toLowerCase());
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const focusLink = useRef(false);
  const focusAdd = useRef(false);

  // Al agregar, el botón se vuelve enlace y el foco pasa al enlace nuevo. Al quitar, vuelve al botón de agregar
  useEffect(() => {
    if (inCart && focusLink.current) {
      focusLink.current = false;
      link.current?.focus();
    }
    if (!inCart && focusAdd.current) {
      focusAdd.current = false;
      addButton.current?.focus();
    }
  }, [inCart]);

  const add = () => {
    const result = addToCart(productId);
    if (result === 'added') {
      focusLink.current = true;
      setNote({ kind: 'ok', text: text.added(title) });
    } else if (result === 'full') {
      setNote({ kind: 'error', text: text.full(CART_MAX_LINES) });
    } else if (result === 'invalid') {
      setNote({ kind: 'error', text: text.invalid });
    }
  };

  const remove = () => {
    focusAdd.current = true;
    removeFromCart(productId);
    setNote({ kind: 'ok', text: screenText.removed(title) });
  };

  return (
    <div className="flex flex-col gap-2">
      {inCart ? (
        <>
          <Button asChild variant={variant}>
            <Link ref={link} to={t.lanes.cart.paths.cart}>
              <ShoppingCart aria-hidden />
              {text.inCart}
            </Link>
          </Button>
          <p data-in-cart="" className="m-0 flex flex-wrap items-center gap-x-2 text-sm">
            <span className="inline-flex items-center gap-1 font-semibold text-heading">
              {text.listed}
              <Check aria-hidden className="size-4" />
            </span>
            <Button
              type="button"
              variant="link"
              className="px-1 text-sm"
              aria-label={screenText.removeLabel(title)}
              onClick={remove}
            >
              {text.remove}
            </Button>
          </p>
        </>
      ) : (
        <Button ref={addButton} type="button" variant={variant} onClick={add}>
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
