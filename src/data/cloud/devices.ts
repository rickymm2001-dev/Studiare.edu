// Dispositivos de la cuenta (A1). Hasta dos registrados. Aquí se leen para Configuración, Dispositivos, se da
// de baja uno, y se pregunta al servidor si este dispositivo es nuevo antes de reclamarlo, para saber si hace
// falta el código del correo. Todo lo decide el servidor (migración 20261201000001). Esto solo lo pregunta.
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

export const DeviceListRowSchema = z.object({
  device_id: z.string().min(1).max(80),
  label: z.string().max(80),
  created_at: z.string(),
  last_seen_at: z.string(),
});

export interface RegisteredDevice {
  deviceId: string;
  label: string;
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
export async function listMyDevices(cloud: Pick<SupabaseClient, 'from'>): Promise<DevicesResult> {
  try {
    const reply = await cloud
      .from('user_devices')
      .select('device_id, label, created_at, last_seen_at')
      .is('removed_at', null)
      .order('created_at', { ascending: true });
    if (reply.error) return { ok: false };
    const data: unknown = reply.data;
    const parsed = z.array(DeviceListRowSchema).safeParse(data);
    if (!parsed.success) return { ok: false };
    return {
      ok: true,
      devices: parsed.data.map((row) => ({
        deviceId: row.device_id,
        label: row.label,
        createdAt: toMillis(row.created_at),
        lastSeenAt: toMillis(row.last_seen_at),
      })),
    };
  } catch {
    return { ok: false };
  }
}

/** Da de baja un dispositivo propio. true si el servidor lo dio de baja, false si no era suyo o ya no estaba */
export async function releaseMyDevice(
  cloud: Pick<SupabaseClient, 'rpc'>,
  deviceId: string,
): Promise<{ ok: true; released: boolean } | { ok: false }> {
  try {
    const reply = await cloud.rpc('release_my_device', { p_device_id: deviceId });
    if (reply.error) return { ok: false };
    const released: unknown = reply.data;
    return { ok: true, released: released === true };
  } catch {
    return { ok: false };
  }
}

/**
 * registered, ya está registrado. ok_new, es nuevo y hay lugar. needs_code, es nuevo, hay lugar y falta probar
 * el correo con un código. full, la cuenta ya tiene el máximo
 */
export const DeviceStatusSchema = z.enum(['registered', 'ok_new', 'needs_code', 'full']);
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
