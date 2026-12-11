// Lector por omisión de las compras con carrito de Mis compras. Un fallo es failed y nunca lanza
import { loadMyCheckouts, type MyCheckoutsResult } from '@/data/commerce/myCheckouts';
import { cloudOrLoad } from './loaders';

export type LoadCheckouts = () => Promise<MyCheckoutsResult>;

export const defaultLoadCheckouts: LoadCheckouts = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? loadMyCheckouts(cloud) : { ok: false, reason: 'unauthorized' };
};
