// Estado de la cuenta en la nube (D-075). Escucha la sesión de Supabase, une la cuenta con el
// perfil local, abre la sesión y aplica el rol que da el servidor. También reclama el dispositivo
// y vigila que siga siendo el único activo de la cuenta. Desde B9 revisa además si el equipo debe dar
// su segundo factor, si un perfil que nació sin formulario debe completar su registro antes de subir
// nada y si Google o el enlace del correo regresaron con un error. Desde B11, con la bandera cloudBank,
// baja el catálogo del banco de la nube al conectar y cada 6 horas. En la demostración no hace nada.
import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect } from 'react';
import { isPregradoBuild } from '@/config/audience';
import {
  changedEffectiveFlags,
  changedFlagNames,
  isFeatureEnabled,
  readStoredFlags,
  RELOAD_FREE_FLAGS,
  type FeatureFlag,
} from '@/config/featureFlags';
import { signupMethodOf } from '@/data/analytics/catalog';
import { trackSignupCompleted } from '@/data/analytics/control';
import {
  readCloudIdentity,
  recordPrivacyAcceptance,
  type CloudIdentity,
} from '@/data/cloud/account';
import { mirrorRemoteOverrides } from '@/data/cloud/adminSettings';
import { mirrorRemoteFlags } from '@/data/cloud/featureFlags';
import { cloudConfigured, loadCloud } from '@/data/cloud/client';
import { forgetDeviceClaim } from '@/data/cloud/device';
import { needsMfaRole, readMfaStatus } from '@/data/cloud/mfa';
import { readOAuthRedirectError, takeOAuthRedirect, withoutOAuthError } from '@/data/cloud/oauth';
import { clearPendingSignup, readPendingSignup } from '@/data/cloud/pendingSignup';
import { useDataApi } from '@/data/context';
import { fetchOutlinesOpen } from '@/data/sync/outlinesOpen';
import { runSync } from '@/data/sync/runSync';
import { refreshCloudPlan } from '@/data/payments/cloudPlan';
import { claimPendingAttribution } from '@/data/attribution/pendingInvite';
import { redeemPendingReferral } from '@/data/referrals/pendingReferral';
import { createSupabaseTransport } from '@/data/sync/supabaseTransport';
import {
  applySignupDefaults,
  hasLocalSignup,
  linkCloudIdentity,
  pushLocalAccount,
  resolveCloudSignup,
} from '@/data/usecases/cloudLink';
import { acceptedNoticeVersion } from '@/data/usecases/profile';
import type { DueSnapshotSync } from '@/features/review/dueSnapshot';
import { CATALOG_REFRESH_MS } from '@/data/bank/questionSource';
import { markTourPending } from '@/features/tour/steps';
import { NO_SIGNUP_PENDING, useAccess } from './accessState';
import { useConfigUpdate } from './configUpdate';
import { signedOutState, useCloud, type CloudState } from './cloudState';
import { endPasswordRecovery, isPasswordRecoveryActive } from '@/data/cloud/recovery';
import { isSignInCheckActive } from '@/data/cloud/signInHold';
import { startDeviceGuard, type DeviceGuard } from './deviceGuard';
import { settlePlanCheck } from './planCheck';
import { usePreferences } from './preferences';
import {
  endSessionEpoch,
  onSessionEpochEnd,
  settleSignOut,
  takeSessionTicket,
} from './sessionEpoch';
import { startSyncScheduler, type SyncScheduler } from './syncScheduler';
import { useSyncStatus } from './syncState';

/**
 * Si Supabase regresó con un error de Google, de Apple o del enlace del correo, lo deja para el aviso del marco
 * de la app, con el proveedor del que volvió la pestaña, olvida lo que el alumno había llenado para registrarse y
 * quita el error de la dirección, para que recargar no lo repita. Solo se lee como del proveedor si esta pestaña
 * salió a él (B9)
 */
function takeOAuthRedirectError(): void {
  const provider = takeOAuthRedirect();
  const error = readOAuthRedirectError(window.location.href, { provider });
  if (!error) return;
  useAccess.getState().setOAuthError(error, provider ?? 'google');
  clearPendingSignup();
  const clean = withoutOAuthError(window.location.href);
  if (clean) window.history.replaceState(window.history.state, '', clean);
}

/** La persona de la sesión que trae un aviso de Supabase, o null si no trae una */
function sessionUserOf(session: unknown): string | null {
  const user = (session as { user?: { id?: unknown } } | null | undefined)?.user;
  return typeof user?.id === 'string' ? user.id : null;
}

/** Va dentro de DataProvider. No pinta nada */
export function CloudBridge() {
  const api = useDataApi();
  const signIn = usePreferences((state) => state.signIn);
  const closeLocalSession = usePreferences((state) => state.closeLocalSession);
  const signOut = usePreferences((state) => state.signOut);
  const setRole = usePreferences((state) => state.setRole);
  const setCloud = useCloud((store) => store.set);

  useEffect(() => {
    if (!cloudConfigured() || api.repos.kind !== 'real') return;
    takeOAuthRedirectError();
    const connect = (cloud: SupabaseClient): (() => void) => {
      const run = { active: true };
      const stopped = () => !run.active;

      // Un solo vigilante por cuenta. Supabase repite SIGNED_IN al volver a enfocar la pestaña y
      // cada sync no debe reclamar otra vez ni abrir otra revisión
      let guard: { authId: string; handle: DeviceGuard } | null = null;
      // La sincronización vive mientras viva el vigilante. Si otro dispositivo gana la cuenta o se
      // cierra la sesión, deja de subir y de bajar en el acto (D-095)
      let syncing: { authId: string; handle: SyncScheduler } | null = null;
      // La foto de tarjetas vencidas del recordatorio por correo (B15, 3.3). Cuando toca, sube con cada sync buena
      let dueSnapshots: Promise<DueSnapshotSync> | null = null;
      const afterGoodSync = (userId: string) => {
        // Se baja en diferido, solo con la bandera de los recordatorios prendida
        if (!isFeatureEnabled('emailReminders')) return;
        dueSnapshots ??= import('@/features/review/dueSnapshot').then((module) =>
          module.createDueSnapshotSync(),
        );
        void dueSnapshots.then((sync) => sync.afterSync(api, cloud, userId));
      };
      // El catálogo del banco de la nube se baja mientras viva la sincronización (B11, 5.3)
      let bankTimer: ReturnType<typeof setInterval> | null = null;
      const stopBank = () => {
        if (bankTimer) clearInterval(bankTimer);
        bankTimer = null;
      };
      const startBank = () => {
        if (!isFeatureEnabled('cloudBank')) return;
        // La fuente de la nube se carga aparte, para no pesar en el JavaScript inicial. Se pone al día
        // al conectar y cada vez que vuelve la red, que pasa otra vez por aquí, y cada 6 horas
        const catchUp = () =>
          import('@/features/shared/useQuestionSource').then(({ catchUpCloudBank }) =>
            catchUpCloudBank(api),
          );
        void catchUp();
        bankTimer ??= setInterval(() => {
          void catchUp();
        }, CATALOG_REFRESH_MS);
      };
      const stopSync = () => {
        stopBank();
        // Otra cuenta o otra sesión vuelve a leer sus recordatorios desde cero
        dueSnapshots = null;
        syncing?.handle.stop();
        syncing = null;
        useSyncStatus.getState().reset();
      };
      const stopGuard = () => {
        guard?.handle.stop();
        guard = null;
        stopSync();
      };
      // Cuando la sesión termina o cambia de persona, el vigilante y la sincronización de la anterior se detienen en el
      // acto. No esperan al SIGNED_OUT, que llega cuando el servidor contesta el cierre, y mientras tanto no deben revisar
      // el dispositivo, sacar con otro motivo ni subir o bajar a nombre de la sesión que ya se cerró
      const stopListening = onSessionEpochEnd(stopGuard);
      // Ganó otro dispositivo, o el servidor no dejó cambiar por el límite diario. Primero el aviso,
      // luego salir del perfil local, lo que también cierra la sesión de la nube solo en este
      // navegador (signOutCloud usa alcance local). Mientras termina de cerrarse, un SIGNED_IN rezagado
      // no vuelve a abrir el perfil local ni reclama la cuenta de nuevo (sessionEpoch.ts)
      const leaveWith = (state: CloudState) => {
        stopSync();
        setCloud(state);
        forgetDeviceClaim();
        useAccess.getState().resetSession();
        signOut();
      };
      const leaveForOtherDevice = () => {
        leaveWith({ status: 'signed-out', reason: 'other_device' });
      };
      const leaveForDeviceLimit = (retryAt: number | null) => {
        leaveWith({ status: 'signed-out', reason: 'device_limit', retryAt });
      };
      // A1. Este es un equipo nuevo y falta el código del correo
      const leaveForDeviceVerify = () => {
        leaveWith({ status: 'signed-out', reason: 'device_verify' });
      };

      /**
       * Segundo factor del equipo (B9). Con la bandera requireMfa, que lee también el servidor, un
       * médico, un instructor, un admin o el dueño sin sesión aal2 ve la pantalla del código. Una sesión que ya lo dio
       * no se vuelve a revisar. El alumno nunca. stale dice si la sesión de la revisión que la pidió ya terminó
       */
      const checkMfa = async (
        identity: CloudIdentity,
        flags: Promise<unknown>,
        stale: () => boolean,
      ) => {
        const access = useAccess.getState();
        await flags;
        if (stale()) return;
        if (!needsMfaRole(identity.role) || !isFeatureEnabled('requireMfa')) {
          access.setMfa({ status: 'not-required' });
          return;
        }
        if (useAccess.getState().mfa.status === 'verified') return;
        if (useAccess.getState().mfa.status === 'not-required')
          access.setMfa({ status: 'checking' });
        const status = await readMfaStatus(cloud);
        if (stale()) return;
        access.setMfa(
          status.kind === 'challenge'
            ? { status: 'challenge', factorId: status.factorId }
            : { status: status.kind },
        );
      };

      // Reintentos de sync cuando falla, con espera creciente de 15 segundos a 5 minutos
      const retry: { failures: number; timer: ReturnType<typeof setTimeout> | null } = {
        failures: 0,
        timer: null,
      };
      const scheduleRetry = () => {
        if (retry.timer) clearTimeout(retry.timer);
        const wait = Math.min(15_000 * 2 ** retry.failures, 300_000);
        retry.failures += 1;
        retry.timer = setTimeout(() => {
          retry.timer = null;
          void sync();
        }, wait);
      };

      const sync = async () => {
        // Si el alumno cierra la sesión mientras esta revisión espera a la nube, si ya la estaba cerrando cuando empezó
        // (la sesión de la nube sigue en el SDK hasta que el servidor contesta el cierre) o si entra otra persona, la
        // revisión no la vuelve a abrir ni escribe nada a su nombre. El SIGNED_OUT que llega después hace su propia
        // revisión (sessionEpoch.ts)
        const ticket = takeSessionTicket();
        const stale = () => stopped() || !ticket.current();
        try {
          // Las banderas de lanzamiento del servidor valen también para quien no ha entrado, porque la
          // tabla las deja leer sin sesión. Mandan sobre el entorno y se aplican al recargar (D-119)
          const flagsBefore = readStoredFlags();
          const flags = mirrorRemoteFlags(cloud).then((result) => {
            if (result !== 'changed' || stopped()) return;
            const update = useConfigUpdate.getState();
            update.bumpFlags();
            const flagsAfter = readStoredFlags();
            // En pregrado los botones de Google y Apple se pintan solos con la bandera nueva (D-154)
            const needsRepaint = (name: FeatureFlag) =>
              !(isPregradoBuild() && RELOAD_FREE_FLAGS.includes(name));
            // Sin copia previa, como en la primera visita, no hay nada viejo que avisar. Las banderas del servidor se
            // aplican sin aviso y sin recargar. Si alguna cambia lo que se ve, el marco vuelve a montar la pantalla
            // abierta. Con los valores de producción iguales a los del servidor no cambia nada
            if (flagsBefore === null) {
              if (changedEffectiveFlags(null, flagsAfter).some(needsRepaint)) {
                update.refreshScreens();
              }
              return;
            }
            // Si solo cambiaron las de Google y Apple, no se pide recargar, para no tapar Entrar con un aviso a quien
            // llega
            if (changedFlagNames(flagsBefore, flagsAfter).some(needsRepaint)) update.set(true);
          });
          const identity = await readCloudIdentity(cloud);
          if (stopped()) return;
          if (!identity) {
            // Si la sesión terminó o cambió de persona mientras se leía, la revisión que lanzó ese aviso limpia lo que
            // toque. Así una lectura vieja no suelta el cierre de otra ni apaga lo de una sesión nueva
            if (!ticket.sameEpoch()) return;
            // La nube ya no tiene sesión. Si se estaba cerrando, ya terminó
            settleSignOut();
            stopGuard();
            forgetDeviceClaim();
            useAccess.getState().resetSession();
            // En pregrado el perfil de este navegador solo se abre con una cuenta. Si la sesión terminó en otra pestaña o ya
            // no estaba al abrir, se cierra aquí también. Va antes de guardar el rol, que escribiría de nuevo el perfil
            // abierto y desharía el cierre de la otra pestaña
            if (isPregradoBuild()) closeLocalSession();
            // Sin sesión nadie tiene un rol. Lo que haya en este dispositivo no vale (D-108)
            setRole('student');
            setCloud(signedOutState(useCloud.getState().state));
            return;
          }
          // Una sesión que el alumno ya estaba cerrando cuando empezó esta revisión, o que terminó o cambió de persona
          // mientras se leía, ya no es de nadie. Se queda como está hasta la revisión que sigue, la del SIGNED_OUT o la
          // de la persona que entró
          if (stale()) return;
          // La sesión de recuperar la contraseña solo sirve para elegirla (A1). No une la cuenta ni reclama el
          // dispositivo hasta que termine, o un equipo nuevo saldría con DV003 antes de guardarla
          if (isPasswordRecoveryActive()) {
            // Al abrir el enlace del correo en frío el estado sigue en comprobando. Se deja como sin sesión
            // para que la app no espere mientras se elige la contraseña
            if (useCloud.getState().state.status === 'checking') setCloud({ status: 'signed-out' });
            return;
          }
          // Entrar con contraseña todavía no sabe si este equipo es nuevo (A1). La pantalla avisa al terminar
          if (isSignInCheckActive()) return;
          // Lo que el alumno llenó en Crear cuenta antes de ir a Google solo sirve para una cuenta que
          // entró con Google. Se lee sin borrarlo y se borra ya unida la cuenta, porque al volver de
          // Google corren dos revisiones a la vez, la del arranque y la de SIGNED_IN. Si solo una lo
          // viera y la otra creara antes el perfil, nacería sin el registro (B9)
          const pending = readPendingSignup();
          const linked = await linkCloudIdentity(
            api,
            identity,
            identity.provider && identity.provider !== 'email' ? pending : null,
          );
          clearPendingSignup();
          if (stale()) return;
          const { userId } = linked;
          // Una cuenta nueva que entró con Google o con Apple y trae el registro que llenó antes (B15, 1.5 y 4.1). Las
          // que llegan sin formulario terminan en Completa tu registro, que lo mide al guardar
          if (linked.created && identity.provider && identity.provider !== 'email' && pending) {
            trackSignupCompleted(pending.consents.product_analytics === true, {
              method: signupMethodOf(identity.provider),
              target_specialty_set: Boolean(pending.details.targetSpecialty),
            });
            markTourPending(userId);
          }
          // Un perfil que nació sin formulario no vio el aviso ni confirmó su edad. No abre la sesión de
          // este navegador, ni sube ni sincroniza nada, hasta saber si la cuenta ya completó su registro
          // en otro lado. Así recargar o quedarse sin red no lo deja pasar. Se decide con lo que tiene el
          // perfil y la nube, no con cómo entró la cuenta (B9)
          const signedUpHere = await hasLocalSignup(api, userId);
          if (stale()) return;
          const access = useAccess.getState();
          if (signedUpHere) {
            access.setSignup(NO_SIGNUP_PENDING);
            signIn(userId);
          } else {
            // Si este navegador tenía abierto otro perfil, se cierra. La app queda tapada hasta saber
            closeLocalSession();
            if (access.signup.status === 'none' || access.signup.userId !== userId) {
              access.setSignup({ status: 'checking', userId });
            }
          }
          setRole(identity.role);
          setCloud({ status: 'linked', identity });
          void checkMfa(identity, flags, stale);
          // La configuración que el admin fijó en el servidor manda sobre la de este navegador. Los
          // motores la leen al abrir la app, así que si cambió se pide recargar
          void mirrorRemoteOverrides(cloud).then((result) => {
            if (result === 'changed' && !stopped()) useConfigUpdate.getState().set(true);
          });
          if (guard?.authId !== identity.authId) {
            stopGuard();
            const handle = startDeviceGuard({
              cloud,
              authId: identity.authId,
              onOtherDevice: leaveForOtherDevice,
              onDeviceLimit: leaveForDeviceLimit,
              onDeviceVerify: leaveForDeviceVerify,
            });
            guard = { authId: identity.authId, handle };
            // La primera revisión reclama la cuenta si este navegador acaba de entrar. Si otro
            // dispositivo la tiene, o el límite diario no dejó cambiar, este ya salió y no sube nada
            // a nombre de la cuenta
            const first = await handle.first;
            if (
              first.status === 'other' ||
              first.status === 'limit' ||
              first.status === 'verify' ||
              stale()
            )
              return;
          }
          if (!signedUpHere) {
            // Ya con el dispositivo reclamado, que es el que ve la fila de la cuenta. Si la nube ya tiene
            // su registro se copia aquí. Si falta, pide Completa tu registro, que guarda y vuelve a pasar
            // por aquí. Si la nube no contesta no deja pasar y lo vuelve a intentar
            const check = await resolveCloudSignup(api, cloud, identity.authId, userId);
            if (stale()) return;
            if (check !== 'complete') {
              useAccess.getState().setSignup({ status: check, userId });
              if (check === 'unknown') scheduleRetry();
              return;
            }
            useAccess.getState().setSignup(NO_SIGNUP_PENDING);
            signIn(userId);
          } else {
            // Una cuenta nueva de pregrado que se registró aquí con el formulario, con el correo o con Google, empieza
            // con la carga diaria de pregrado, igual que la que completa su registro. Solo si la nube todavía no tiene
            // su registro, así que va antes de subir la cuenta y de registrar el aviso
            await applySignupDefaults(api, cloud, identity.authId, userId);
            if (stale()) return;
          }
          // Antes de subir la cuenta se pone de acuerdo la foto de perfil y los datos opcionales. Gana
          // lo más reciente, así un dispositivo nuevo o uno que se quedó atrás baja lo de la nube (B2, H29)
          await pushLocalAccount(api, cloud, identity.authId, userId);
          if (stale()) return;
          // Se registra la versión del aviso que el alumno aceptó de verdad, en Crear cuenta o en Completa
          // tu registro, y no la que trae la app ahora. Una versión nueva se registra cuando la acepte
          // (D-104). Un perfil que nació sin formulario no tiene ninguna hasta completar su registro
          const accepted = await acceptedNoticeVersion(api, userId);
          if (accepted) await recordPrivacyAcceptance(cloud, identity.authId, accepted);
          if (stale()) return;
          // El código del enlace de invitación que se abrió en este navegador se canjea ya con el
          // dispositivo reclamado y el registro completo, así quien todavía no acepta el aviso ni
          // confirma su edad no manda nada. Sin código guardado no hace nada (respuesta 77, B7)
          void redeemPendingReferral(cloud);
          // La atribución del enlace de invitación de pregrado (E1). Se reclama una sola vez por cuenta, con el token
          // guardado o sin él, ya con el dispositivo reclamado y el registro completo. La base decide todo
          if (isPregradoBuild()) void claimPendingAttribution(cloud, identity.authId);
          if (syncing?.authId !== identity.authId) {
            syncing?.handle.stop();
            const status = useSyncStatus.getState();
            const handle = startSyncScheduler({
              run: async () => {
                // El plan lo decide el servidor, así que se refleja aquí en cada ciclo (D-096). Si no
                // quedó guardado, los candados dejan de esperarlo (B8, planCheck.ts)
                const cloudPlan = await refreshCloudPlan(api, cloud, userId);
                await settlePlanCheck(api, userId, identity.authId);
                const result = await runSync({
                  api,
                  transport: createSupabaseTransport(cloud),
                  userId,
                  authId: identity.authId,
                  // Si my_plan no contestó se supone Gratis. Así los apuntes que el servidor pudo
                  // ignorar se vuelven a mandar con el primer plan de pago confirmado (B8)
                  plan: cloudPlan?.plan ?? 'free',
                  // En pregrado los apuntes también suben con las herramientas o con un curso vigente, sin
                  // plan de pago. Lo decide el servidor y runSync solo lo pregunta si hay apuntes en juego
                  ...(isPregradoBuild() ? { outlinesOpen: () => fetchOutlinesOpen(cloud) } : {}),
                });
                // Con la bajada de la bitácora en pausa por una versión nueva, lo que se calcula vería una bitácora incompleta
                if (result.status === 'ok' && !result.blockedByNewerVersion) afterGoodSync(userId);
                return result;
              },
              report: status.set,
              paused: () => useSyncStatus.getState().paused,
            });
            syncing = { authId: identity.authId, handle };
            status.setSyncNow(() => handle.syncNow());
          }
          // Con la bandera cloudBank, que llega del servidor, el catálogo se baja al conectar. El
          // dispositivo ya está reclamado, que es lo que piden las funciones del banco
          void flags.then(() => {
            if (!stale()) startBank();
          });
          retry.failures = 0;
        } catch {
          // Una revisión de una sesión que ya terminó no avisa que la nube falló ni reintenta a su nombre
          if (stale()) return;
          // Sin conexión o con el servidor caído. Se queda con el rol de la última vez que se
          // verificó, se avisa que la nube falló y se vuelve a intentar con espera creciente
          setCloud({ status: 'error' });
          scheduleRetry();
        }
      };
      void sync();
      const recheck = () => {
        retry.failures = 0;
        if (retry.timer) clearTimeout(retry.timer);
        retry.timer = null;
        void sync();
      };
      // Intentar de nuevo y Completa tu registro vuelven a pasar por aquí (B9)
      useAccess.getState().setRecheck(recheck);
      const onOnline = recheck;
      window.addEventListener('online', onOnline);
      // La persona de la última sesión que avisó Supabase, para notar si entra otra sin pasar por SIGNED_OUT
      let sessionUser: string | null = null;
      const { data } = cloud.auth.onAuthStateChange((event, session) => {
        // La verificación del enlace de recuperación (PASSWORD_RECOVERY con el token de la dirección) la hace el
        // oyente que crea el cliente (data/cloud/client.ts), porque este puente puede montarse tarde. Aquí solo se
        // revisa. Si la sesión se cierra, la recuperación termina
        if (event === 'SIGNED_OUT') {
          endPasswordRecovery();
          // El SDK ya quitó la sesión, la cerrara esta pestaña u otra. Lo que empezó con ella deja de escribir y el
          // cierre que estaba en curso ya terminó
          sessionUser = null;
          settleSignOut();
          endSessionEpoch();
        } else {
          const user = sessionUserOf(session);
          if (user !== null) {
            // Otra persona entró, por ejemplo en otra pestaña. Lo que empezó con la anterior deja de escribir
            // Su segundo factor, su dispositivo, su perfil abierto y su rol no pasan a la nueva. La revisión de la nueva
            // abre lo suyo
            if (sessionUser !== null && sessionUser !== user) {
              endSessionEpoch();
              forgetDeviceClaim();
              closeLocalSession();
              setRole('student');
              useAccess.getState().resetSession();
            }
            sessionUser = user;
          }
        }
        // Supabase pide no esperar llamadas dentro del aviso, así que se agenda aparte
        if (
          event === 'SIGNED_IN' ||
          event === 'SIGNED_OUT' ||
          event === 'USER_UPDATED' ||
          event === 'PASSWORD_RECOVERY'
        ) {
          setTimeout(() => void sync(), 0);
        }
      });
      return () => {
        run.active = false;
        if (retry.timer) clearTimeout(retry.timer);
        if (useAccess.getState().recheck === recheck) useAccess.getState().setRecheck(null);
        window.removeEventListener('online', onOnline);
        stopListening();
        stopGuard();
        data.subscription.unsubscribe();
      };
    };

    // El SDK de Supabase se baja aparte del JavaScript inicial. Mientras llega, el estado sigue en
    // comprobando, que es como arranca con la nube configurada
    let cancelled = false;
    let disconnect: (() => void) | null = null;
    void loadCloud().then((cloud) => {
      if (cancelled) return;
      if (cloud) disconnect = connect(cloud);
      else setCloud({ status: 'error' });
    });
    return () => {
      cancelled = true;
      disconnect?.();
    };
  }, [api, signIn, closeLocalSession, signOut, setRole, setCloud]);

  return null;
}
