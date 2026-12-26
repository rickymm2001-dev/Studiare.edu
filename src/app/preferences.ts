// Preferencias de este dispositivo. Viven en localStorage y no en IndexedDB porque hacen falta
// antes de abrir la base y no son datos del alumno (D-036). Se validan con zod al leer.
// El rol es el selector sin login de la pantalla 26. En producción lo dará la cuenta real.
// Sin la bandera demoTools, como en producción, la base es siempre Mi cuenta y el rol no se elige en
// el dispositivo (pregunta 73, 5.4 del plan del cambio, B7).
import { z } from 'zod';
import { create } from 'zustand';
import { isFeatureEnabled } from '@/config/featureFlags';
import { forgetStudentDates } from '@/data/catalog/studentDatesLocal';
import { cloudConfigured, forgetStoredCloudSession, loadCloud } from '@/data/cloud/client';
import { RoleSchema } from '@/data/schemas/common';
import { forgetSurveyLocal } from '@/features/survey/surveyLocal';
import { AppearanceSchema, DEFAULT_APPEARANCE } from '@/ui/appearance';
import { THEME_PREFERENCES } from '@/ui/theme';
import { beginSignOut } from './sessionEpoch';
import { useAccess } from './accessState';

export const DevicePreferencesSchema = z.object({
  /** Claro por omisión, a pedido de Ricardo. Oscuro o igual que el sistema solo si el alumno lo elige */
  theme: z.enum(THEME_PREFERENCES).catch('light'),
  /**
   * El alumno eligió el tema con el botón de la barra o en Apariencia. Antes el tema por omisión era el del
   * sistema y se guardaba sin que nadie lo eligiera, así que un system guardado sin esta marca se lee como claro
   */
  themeChosen: z.boolean().catch(false),
  role: RoleSchema.catch('student'),
  /** Base activa. real es Mi cuenta (enarm_real) y demo es Demostración (enarm_demo), D-024 */
  database: z.enum(['real', 'demo']).catch('real'),
  /**
   * Perfil con sesión abierta en Mi cuenta. Inicio de sesión simulado y local, sin contraseña
   * (3.2). En producción lo dará la cuenta real. En la demo siempre es el alumno de demostración
   */
  sessionUserId: z.string().max(40).nullable().catch(null),
  /** Fuente, tamaño, fondo y movimiento que elige el alumno (D-061) */
  appearance: AppearanceSchema.catch(DEFAULT_APPEARANCE),
  /** Riel lateral oculto en computadora con el botón de menú (D-117). Es comodidad de esta pantalla */
  navCollapsed: z.boolean().catch(false),
});
export type DevicePreferences = z.infer<typeof DevicePreferencesSchema>;

export const PREFERENCES_STORAGE_KEY = 'enarm.preferences.v1';

export const DEFAULT_PREFERENCES: DevicePreferences = DevicePreferencesSchema.parse({});

/** Lo que decide qué preferencias valen en este entorno. Las pruebas lo pasan a mano */
export interface PreferenceGuards {
  /** La bandera demoTools. Apagada en producción, donde no se llega a la base de demostración */
  demoTools: boolean;
  /** Con la nube el rol lo da el servidor (D-075, D-108) */
  cloud: boolean;
}

const currentGuards = (): PreferenceGuards => ({
  demoTools: isFeatureEnabled('demoTools'),
  cloud: cloudConfigured(),
});

/**
 * La base que vale en este entorno (pregunta 73, 5.4). Sin la bandera demoTools es siempre Mi cuenta,
 * aunque el navegador guarde Demostración o alguien la pida
 */
export function allowedDatabase(
  database: DevicePreferences['database'],
  guards: PreferenceGuards = currentGuards(),
): DevicePreferences['database'] {
  return guards.demoTools ? database : 'real';
}

/**
 * El rol que vale en este entorno. Sin la bandera demoTools ni la nube es alumno, porque con el
 * selector cerrado nadie pudo elegir otro. Con la nube el rol guardado es el último que dio el servidor
 * y se queda mientras vuelve a verificarse (D-108)
 */
export function allowedRole(
  role: DevicePreferences['role'],
  guards: PreferenceGuards = currentGuards(),
): DevicePreferences['role'] {
  return guards.demoTools || guards.cloud ? role : 'student';
}

/** Las preferencias con lo que no puede valer en este entorno ya corregido */
export function guardPreferences(
  prefs: DevicePreferences,
  guards: PreferenceGuards = currentGuards(),
): DevicePreferences {
  return {
    ...prefs,
    database: allowedDatabase(prefs.database, guards),
    role: allowedRole(prefs.role, guards),
  };
}

/** Un tema del sistema que nadie eligió, guardado cuando ese era el valor por omisión, vuelve a claro */
function withLightDefault(prefs: DevicePreferences): DevicePreferences {
  return !prefs.themeChosen && prefs.theme === 'system' ? { ...prefs, theme: 'light' } : prefs;
}

export function readStoredPreferences(
  storage: Pick<Storage, 'getItem'> | undefined,
  guards: PreferenceGuards = currentGuards(),
): DevicePreferences {
  try {
    const raw = storage?.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = DevicePreferencesSchema.safeParse(JSON.parse(raw));
    return parsed.success
      ? guardPreferences(withLightDefault(parsed.data), guards)
      : DEFAULT_PREFERENCES;
  } catch {
    // Almacenamiento bloqueado o JSON corrupto. La app sigue con los valores por defecto
    return DEFAULT_PREFERENCES;
  }
}

function safeLocalStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function writeStoredPreferences(prefs: DevicePreferences): void {
  try {
    safeLocalStorage()?.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ventana privada o almacenamiento lleno. La preferencia dura solo esta sesión
  }
}

interface PreferencesState extends DevicePreferences {
  /** Guarda el tema que elige el alumno. Vale para todas las pantallas y se lleva a las otras pestañas */
  setTheme: (theme: DevicePreferences['theme']) => void;
  setRole: (role: DevicePreferences['role']) => void;
  setDatabase: (database: DevicePreferences['database']) => void;
  setAppearance: (patch: Partial<DevicePreferences['appearance']>) => void;
  setNavCollapsed: (navCollapsed: boolean) => void;
  signIn: (userId: string) => void;
  /**
   * Deja este navegador sin perfil abierto, sin cerrar la sesión de la nube. La usa el puente mientras
   * un perfil que nació sin formulario completa su registro (B9)
   */
  closeLocalSession: () => void;
  signOut: () => void;
}

export const usePreferences = create<PreferencesState>()((set, get) => {
  const update = (patch: Partial<DevicePreferences>) => {
    set(patch);
    const { theme, themeChosen, role, database, sessionUserId, appearance, navCollapsed } = get();
    writeStoredPreferences({
      theme,
      themeChosen,
      role,
      database,
      sessionUserId,
      appearance,
      navCollapsed,
    });
  };
  return {
    ...readStoredPreferences(safeLocalStorage()),
    setTheme: (theme) => {
      update({ theme, themeChosen: true });
    },
    setRole: (role) => {
      update({ role: allowedRole(role) });
    },
    setDatabase: (database) => {
      // Sin la bandera demoTools ningún botón ni enlace lleva a la base de demostración (5.4)
      update({ database: allowedDatabase(database) });
    },
    setAppearance: (patch) => {
      update({ appearance: { ...get().appearance, ...patch } });
    },
    setNavCollapsed: (navCollapsed) => {
      update({ navCollapsed });
    },
    signIn: (userId) => {
      update({ sessionUserId: userId });
    },
    closeLocalSession: () => {
      if (get().sessionUserId === null) return;
      // Otra cuenta entra en este navegador. Las fechas de la anterior, con sus notas, no se quedan guardadas aquí
      forgetStudentDates();
      update({ sessionUserId: null });
    },
    signOut: () => {
      // Desde aquí, lo que el puente de la nube empezó con esta sesión, o empiece mientras la nube termina de cerrarla,
      // ya no la vuelve a abrir ni escribe nada a su nombre (sessionEpoch.ts)
      const signOutSettled = beginSignOut();
      // El borrador de la encuesta (texto libre) y lo que se decidió con su franja no se quedan en un navegador que se
      // comparte. También cubre Borrar mis datos y Eliminar mi cuenta, que terminan aquí
      forgetSurveyLocal();
      // Lo mismo las fechas importantes del alumno, que llevan sus notas
      forgetStudentDates();
      // Con cuenta en la nube el rol lo da el servidor, así que al salir vuelve a alumno (D-075)
      update(
        cloudConfigured() ? { sessionUserId: null, role: 'student' } : { sessionUserId: null },
      );
      // Si el SDK aún no se bajaba, se espera, para que la sesión de la nube sí se cierre. Si no
      // se pudo bajar, se quita la sesión guardada para que no vuelva a abrirse sola. El SDK termina
      // de cerrarla cuando ya la quitó y avisó SIGNED_OUT. Al acabar, bien o mal, la siguiente sesión
      // vuelve a contar
      void loadCloud()
        .then(async (cloud) => {
          if (cloud) {
            // El cierre de sesión de la nube vive con el resto de la cuenta, que no hace falta para abrir la app (14.4)
            const { signOutCloud } = await import('@/data/cloud/account');
            // Si el SDK no pudo cerrarla no hay SIGNED_OUT, así que el puente revisa a mano y limpia como sin sesión
            if (!(await signOutCloud(cloud))) useAccess.getState().recheck?.();
            return;
          }
          const storage = safeLocalStorage();
          if (cloudConfigured() && storage) forgetStoredCloudSession(storage);
        })
        .finally(signOutSettled);
    },
  };
});

/**
 * El tema que se cambia en una pestaña se ve en las demás del mismo navegador. El evento storage solo llega a
 * las otras pestañas, nunca a la que guardó. Solo se toma el tema, lo demás sigue su propio camino
 */
export function syncThemeFromStorage(event: Pick<StorageEvent, 'key' | 'newValue'>): void {
  if (event.key !== PREFERENCES_STORAGE_KEY || event.newValue === null) return;
  const next = readStoredPreferences({ getItem: () => event.newValue });
  const { theme, themeChosen } = usePreferences.getState();
  if (next.theme !== theme || next.themeChosen !== themeChosen) {
    usePreferences.setState({ theme: next.theme, themeChosen: next.themeChosen });
  }
}

if (typeof window !== 'undefined') window.addEventListener('storage', syncThemeFromStorage);
