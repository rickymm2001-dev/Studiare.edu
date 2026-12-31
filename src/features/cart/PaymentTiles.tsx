// Cómo quieres pagar, con un renglón por forma de pago. Mercado Pago, Apple Pay y Google Pay, cada uno con su marca y su
// nombre, sin explicación debajo (lo pidió Ricardo el 22 de diciembre de 2026). Lo usan el carrito y la compra de un solo
// curso. Apple Pay y Google Pay se cobran los dos con Stripe, así que para el servidor son el mismo método, card
import type { CartMethod } from '@/data/commerce/cartCheckout';
import { t } from '@/i18n/es-MX';
import { ApplePayMark, GooglePayMark, MercadoPagoMark } from '@/ui/components/payment-marks';
import { RadioCards, type RadioCardOption } from '@/ui/components/radio-cards';

export type WalletBrand = 'applePay' | 'googlePay';

/**
 * La opción elegida va en pastel con su orilla en cielo, no en marino. RadioCards es de toda la app, así que el cambio se
 * queda aquí
 */
export const methodCardsClass =
  '[&_[role=radio]]:border [&_[role=radio][data-state=checked]]:border-indicator [&_[role=radio][data-state=checked]]:bg-primary-soft';

type PaymentTile = 'mercadopago' | WalletBrand;

export function PaymentTiles({
  legend,
  method,
  brand,
  onChange,
  mercadoPago,
  wallets,
}: {
  legend: string;
  method: Extract<CartMethod, 'mercadopago' | 'card'>;
  /** Cuál de las dos billeteras se ve elegida cuando el método es card */
  brand: WalletBrand;
  /** brand solo llega con card */
  onChange: (method: 'mercadopago' | 'card', brand?: WalletBrand) => void;
  mercadoPago: boolean;
  wallets: boolean;
}) {
  const methods = t.lanes.commerce.purchase.methods;
  // Las marcas miden distinto de ancho. En un hueco igual los nombres quedan alineados
  const slot = 'flex w-11 justify-center';
  const options: RadioCardOption<PaymentTile>[] = [];
  if (mercadoPago) {
    options.push({
      value: 'mercadopago',
      label: methods.mercadopago.label,
      icon: (
        <span className={slot}>
          <MercadoPagoMark className="h-6" />
        </span>
      ),
    });
  }
  if (wallets) {
    options.push(
      {
        value: 'applePay',
        label: methods.applePay.label,
        icon: (
          <span className={slot}>
            <ApplePayMark />
          </span>
        ),
      },
      {
        value: 'googlePay',
        label: methods.googlePay.label,
        icon: (
          <span className={slot}>
            <GooglePayMark />
          </span>
        ),
      },
    );
  }
  return (
    <RadioCards<PaymentTile>
      legend={legend}
      className={methodCardsClass}
      value={method === 'card' ? brand : 'mercadopago'}
      onValueChange={(next) => {
        if (next === 'mercadopago') onChange('mercadopago');
        else onChange('card', next);
      }}
      options={options}
    />
  );
}
