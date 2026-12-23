// Cómo quieres pagar, con un botón por forma de pago. Mercado Pago, Apple Pay y Google Pay, cada uno con su marca y su
// nombre, sin explicación debajo (lo pidió Ricardo el 22 de diciembre de 2026). Lo usan el carrito y la compra de un solo
// curso. Apple Pay y Google Pay se cobran los dos con Stripe, así que para el servidor son el mismo método, card
import type { CartMethod } from '@/data/commerce/cartCheckout';
import { t } from '@/i18n/es-MX';
import { ApplePayMark, GooglePayMark, MercadoPagoMark } from '@/ui/components/payment-marks';
import { RadioCards, type RadioCardOption } from '@/ui/components/radio-cards';

export type WalletBrand = 'applePay' | 'googlePay';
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
  const options: RadioCardOption<PaymentTile>[] = [];
  if (mercadoPago) {
    options.push({
      value: 'mercadopago',
      label: methods.mercadopago.label,
      icon: <MercadoPagoMark className="h-6" />,
    });
  }
  if (wallets) {
    options.push(
      { value: 'applePay', label: methods.applePay.label, icon: <ApplePayMark /> },
      { value: 'googlePay', label: methods.googlePay.label, icon: <GooglePayMark /> },
    );
  }
  return (
    <RadioCards<PaymentTile>
      legend={legend}
      layout="tiles"
      value={method === 'card' ? brand : 'mercadopago'}
      onValueChange={(next) => {
        if (next === 'mercadopago') onChange('mercadopago');
        else onChange('card', next);
      }}
      options={options}
    />
  );
}
