// Dispositivos de la cuenta (A1). Es el historial de dónde se ha abierto, sin tope (20261231000001). Aquí se
// leen para Configuración, Dispositivos, se da de baja uno, y se pregunta al servidor si este dispositivo es
// nuevo antes de reclamarlo, para saber si hace falta el código del correo. Todo lo decide el servidor. Esto
// solo lo pregunta.
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

/**
 * Una fila de my_devices. El servidor no entrega el device_id ni su huella, solo el id de la fila, y dice
 * con is_current si este navegador es ese dispositivo
 */
export const DeviceListRowSchema = z.object({
  id: z.number().int(),
  label: z.string().max(80),
  created_at: z.string(),
  last_seen_at: z.string(),
  is_current: z.boolean(),
});

export interface RegisteredDevice {
  /** El id de la fila en el servidor. Es lo que recibe la baja */
  id: number;
  label: string;
  /** El servidor dice que este navegador es este dispositivo */
  isCurrent: boolean;
  /** Milisegundos desde 1970 */
  createdAt: number;
  lastSeenAt: number;
}

export type DevicesResult = { ok: true; devices: RegisteredDevice[] } | { ok: false };

function toMillis(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Los dispositivos registrados de quien llama, el más antiguo primero. Las bajas no se muestran */
export async function listMyDevices(
  cloud: Pick<SupabaseClient, 'rpc'>,
  deviceId: string,
): Promise<DevicesResult> {
  try {
    const reply = await cloud.rpc('my_devices', { p_device_id: deviceId });
    if (reply.error) return { ok: false };
    const data: unknown = reply.data;
    const parsed = z.array(DeviceListRowSchema).safeParse(data);
    if (!parsed.success) return { ok: false };
    return {
      ok: true,
      devices: parsed.data.map((row) => ({
        id: row.id,
        label: row.label,
        isCurrent: row.is_current,
        createdAt: toMillis(row.created_at),
        lastSeenAt: toMillis(row.last_seen_at),
      })),
    };
  } catch {
    return { ok: false };
  }
}

/**
 * Da de baja un dispositivo propio por el id de su fila. true si el servidor lo dio de baja. El servidor lo
 * rechaza (42501) si la sesión no es la activa ni probó el correo con un código, y entonces es ok false
 */
export async function releaseMyDevice(
  cloud: Pick<SupabaseClient, 'rpc'>,
  id: number,
): Promise<{ ok: true; released: boolean } | { ok: false }> {
  try {
    const reply = await cloud.rpc('release_my_device', { p_id: id });
    if (reply.error) return { ok: false };
    const released: unknown = reply.data;
    return { ok: true, released: released === true };
  } catch {
    return { ok: false };
  }
}

/**
 * registered, ya está registrado. ok_new, es nuevo y entra. needs_code, es nuevo y falta probar el correo con
 * un código. Ya no hay un cuarto estado, porque no hay tope de dispositivos
 */
export const DeviceStatusSchema = z.enum(['registered', 'ok_new', 'needs_code']);
export type DeviceStatus = z.infer<typeof DeviceStatusSchema>;

/** Qué le pasaría a este dispositivo si reclamara la cuenta ahora. null si no se pudo saber */
export async function readDeviceStatus(
  cloud: Pick<SupabaseClient, 'rpc'>,
  deviceId: string,
): Promise<DeviceStatus | null> {
  try {
    const reply = await cloud.rpc('device_status', { p_device_id: deviceId });
    if (reply.error) return null;
    const status: unknown = reply.data;
    const parsed = DeviceStatusSchema.safeParse(status);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
