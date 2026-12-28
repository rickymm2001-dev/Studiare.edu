// Lector por omisión de la billetera de las compras de Mis compras (Apple Pay o Google Pay). Un fallo es failed y nunca
// lanza
import {
  loadMyPurchaseWallets,
  type MyPurchaseWalletsResult,
} from '@/data/commerce/myPurchaseWallets';
import { cloudOrLoad } from './loaders';

export type LoadPurchaseWallets = () => Promise<MyPurchaseWalletsResult>;

export const defaultLoadPurchaseWallets: LoadPurchaseWallets = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? loadMyPurchaseWallets(cloud) : { ok: false, reason: 'unauthorized' };
};
