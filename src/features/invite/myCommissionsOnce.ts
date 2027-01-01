// my_commissions, una sola vez por cuenta mientras la app está abierta. Lo preguntan el menú, Cuenta y el resumen para
// invitar, y lo que falla se vuelve a pedir la próxima vez. SideNav arranca con la app, así que aquí no se importa de forma
// directa la lectura, que valida con zod
import type { fetchMyCommissions } from '@/data/attribution/myCommissions';

type Cloud = Parameters<typeof fetchMyCommissions>[0];
type Reply = Awaited<ReturnType<typeof fetchMyCommissions>>;

const asked = new Map<string, Promise<Reply>>();

/** Null si no se pudo leer */
export function myCommissionsOnce(accountId: string, cloud: Cloud): Promise<Reply> {
  const known = asked.get(accountId);
  if (known) return known;
  const reply: Promise<Reply> = import('@/data/attribution/myCommissions')
    .then((module) => module.fetchMyCommissions(cloud, 1))
    .catch(() => null)
    .then((value) => {
      if (value === null && asked.get(accountId) === reply) asked.delete(accountId);
      return value;
    });
  asked.set(accountId, reply);
  return reply;
}

export function resetMyCommissionsOnce(): void {
  asked.clear();
}
