// my_credits, una sola vez por cuenta mientras la app está abierta, igual que myCommissionsOnce.ts. Lo preguntan el menú,
// Cuenta y el resumen para invitar, y lo que falla se vuelve a pedir la próxima vez. La lectura valida con zod, así que se
// importa aparte del arranque
import type { fetchMyCredits } from '@/data/attribution/myCredits';

type Cloud = Parameters<typeof fetchMyCredits>[0];
type Reply = Awaited<ReturnType<typeof fetchMyCredits>>;

const asked = new Map<string, Promise<Reply>>();

/** Null si no se pudo leer */
export function myCreditsOnce(accountId: string, cloud: Cloud): Promise<Reply> {
  const known = asked.get(accountId);
  if (known) return known;
  const reply: Promise<Reply> = import('@/data/attribution/myCredits')
    .then((module) => module.fetchMyCredits(cloud, 1))
    .catch(() => null)
    .then((value) => {
      if (value === null && asked.get(accountId) === reply) asked.delete(accountId);
      return value;
    });
  asked.set(accountId, reply);
  return reply;
}

export function resetMyCreditsOnce(): void {
  asked.clear();
}
