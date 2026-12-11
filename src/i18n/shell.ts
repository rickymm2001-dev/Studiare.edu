// Los textos de las piezas del armazón de la app que no son de navegación, el encabezado con el nivel y la racha,
// la escalera de niveles, los avisos de otro dispositivo y de entrada, para que el JavaScript inicial no cargue
// features.ts ni accounts.ts completos (14.4). Esos módulos importan estos bloques y los componen en t.
import { plural } from './plural';

export const levelLadderText = {
  title: 'Niveles y títulos',
  current: (level: number, title: string, xp: string) =>
    `Vas en el nivel ${level}, ${title}, con ${xp} XP en total.`,
  close: 'Cerrar',
  toNextLevel: (left: string, level: number) => `Te faltan ${left} XP para el nivel ${level}`,
  nextTitle: (title: string, level: number, left: string) =>
    `Siguiente título, ${title} en el nivel ${level}. Te faltan ${left} XP.`,
  maxTitle: 'Ya tienes el título más alto. Sigue sumando niveles.',
  levels: 'Niveles',
  titleColumn: 'Título',
  xpColumn: 'XP total para llegar',
  range: (from: number, to: number) => `${from} a ${to}`,
  fromLevel: (from: number) => `${from} en adelante`,
  you: 'tú',
  howTo:
    'Ganas XP con cada tarjeta repasada (3), cada pregunta correcta (10 a 30 según dificultad) o intentada (2), y con los retos. La racha suma hasta 50% extra.',
} as const;

export const headerStatsText = {
  streak: (days: number) => `Racha de ${plural(days, 'día', 'días')}`,
  level: (level: number, title: string, into: number, next: number) =>
    `Nivel ${level}, ${title}. ${into.toLocaleString('es-MX')} de ${next.toLocaleString('es-MX')} XP para el siguiente nivel`,
  short: (level: number) => `Nivel ${level}`,
  titled: (level: number, title: string) => `Nivel ${level} · ${title}`,
  // La píldora de la barra pizarra (D-150)
  chip: (level: number, xp: number) => `Nivel ${level} · ${xp.toLocaleString('es-MX')} XP`,
  left: (xp: number, next: number) => `${xp.toLocaleString('es-MX')} XP para el nivel ${next}`,
  profile: 'Tu perfil',
  openLevels: 'Ver niveles y títulos',
} as const;

export const otherDeviceText = {
  title: 'Tu cuenta se abrió en otro dispositivo',
  body: 'Alguien entró con tu cuenta en otro dispositivo, que puedes haber sido tú. Solo puede estar abierta en uno a la vez, así que cerramos tu sesión aquí. Si quieres seguir en este dispositivo, vuelve a entrar. Eso cerrará la sesión del otro. Si no fuiste tú, cambia tu contraseña.',
  reenter: 'Volver a entrar aquí',
  dismiss: 'Entendido',
} as const;

/** El nombre de cada proveedor con el que se entra sin contraseña, como lo ve el alumno */
const oauthProviderNames = { google: 'Google', apple: 'Apple' } as const;
type OAuthProviderKey = keyof typeof oauthProviderNames;

// Los del proveedor son funciones de su clave, para decir Google o Apple según de dónde volvió la pestaña
export const oauthErrorText = {
  providers: oauthProviderNames,
  title: (provider: OAuthProviderKey) => `No pudiste entrar con ${oauthProviderNames[provider]}`,
  linkTitle: 'No pudiste entrar con el enlace',
  invitation_required: (provider: OAuthProviderKey) =>
    provider === 'apple'
      ? 'Tu correo de Apple no tiene invitación. Mientras preparamos el lanzamiento solo entran personas invitadas. Si elegiste Ocultar mi correo, Apple nos manda un correo distinto del tuyo. Entra con el correo con el que te invitaron.'
      : 'Tu correo de Google no tiene invitación. Mientras preparamos el lanzamiento solo entran personas invitadas. Si te invitaron con otro correo, entra con ese.',
  cancelled: (provider: OAuthProviderKey) =>
    `Cancelaste la entrada con ${oauthProviderNames[provider]}. No se creó ninguna cuenta.`,
  failed: (provider: OAuthProviderKey) =>
    `${oauthProviderNames[provider]} o el servidor no respondieron. Intenta de nuevo o entra con tu correo.`,
  // Lleva de vuelta a Entrar después de cancelar o de una falla del proveedor
  retryLink: 'Volver a intentar',
  link_expired:
    'El enlace de tu correo venció o ya se usó. Si solo querías entrar, usa tu correo y tu contraseña. Si no la recuerdas, pide una nueva.',
  link_failed:
    'No pudimos abrir tu sesión con ese enlace. Entra con tu correo y tu contraseña. Si no la recuerdas, pide una nueva.',
  forgotLink: 'Olvidé mi contraseña',
  signInLink: 'Entrar con mi contraseña',
  dismiss: 'Entendido',
} as const;

export const accessGateText = {
  checkingSignup: 'Revisando tu registro…',
  unknownTitle: 'No pudimos revisar tu registro',
  unknownBody:
    'Necesitamos la nube para saber si ya completaste tu registro. Revisa tu conexión e intenta de nuevo.',
  signOut: 'Cerrar sesión',
} as const;

export const mfaCheckingText = 'Revisando tu segundo factor…';
