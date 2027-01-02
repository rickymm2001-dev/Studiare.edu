// Marco de la app. Salto al contenido, encabezado, aviso sin conexión, contenido y navegación.
import { FlaskConical, Info, Search, WifiOff } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useMatches,
  useNavigate,
  useNavigationType,
} from 'react-router';
import logoDarkUrl from '@/assets/brand/studiare-logo-dark.png';
import logoUrl from '@/assets/brand/studiare-logo.png';
import { isFeatureEnabled } from '@/config/featureFlags';
import { isPregradoBuild } from '@/config/audience';
import { accessLaneText } from '@/i18n/lanes/access';
import { migrationLaneText } from '@/i18n/lanes/migration';
import { landingPath } from '@/i18n/lanes/publicPaths';
import { t } from '@/i18n/core';
import { cn } from '@/ui/cn';
import { DESKTOP_QUERY, useMediaQuery } from '@/ui/hooks/use-media-query';
import { useOnlineStatus } from '@/ui/hooks/use-online-status';
import { useApplyAppearance } from '@/ui/appearance';
import { useApplyTheme } from '@/ui/theme';
import { useToasts } from '@/ui/components/toastStore';
import { ThemeToggle } from './ThemeToggle';
import { useBankNotice } from '@/features/shared/bankNotice';
import { useQuestionSourceKind } from '@/features/shared/questionSourceKind';
import { TourLauncher } from '@/features/tour/TourLauncher';
import { focusExitOf, HOME_BY_ROLE, isCatalogPath, isLessonPath, navForRole } from '../navigation';
import { isPublicScreenPath, screenPath } from '../screens';
import { useSession } from '../session';
import { usePreferences } from '../preferences';
import { useAccess } from '../accessState';
import { useCloud } from '../cloudState';
import { useConfigUpdate } from '../configUpdate';
import { AccessGate } from './AccessGate';
import { AccountMenu } from './AccountMenu';
import { BottomNav } from './BottomNav';
import { CartBadgeSlot } from './CartBadgeSlot';
import { ConfigUpdateNotice } from './ConfigUpdateNotice';
import { NoticeUpdateNotice } from './NoticeUpdateNotice';
import { DeviceBlockNotice } from '@/features/access/DeviceBlockNotice';
import { DeviceLimitNotice } from './DeviceLimitNotice';
import { MovedNoticeLauncher } from './MovedNoticeLauncher';
import { OAuthErrorNotice } from './OAuthErrorNotice';
import { OrganizationSync } from './OrganizationSync';
import { OtherDeviceNotice } from './OtherDeviceNotice';
import { PwaUpdatePrompt } from './PwaUpdatePrompt';
import { NOT_FOUND_ROUTE_ID } from './notFoundRoute';
import { RecoveryRedirect } from './RecoveryRedirect';
import { useScreenInUse } from './screenInUse';
import { SyncVersionNotice } from './SyncVersionNotice';
import { SignOutLauncher } from './SignOutLauncher';
import { SiteNoticeLauncher } from './SiteNoticeLauncher';
import { SurveyNoticeLauncher } from './SurveyNoticeLauncher';
import { GuestNav } from './GuestNav';
import { HeaderStats } from './HeaderStats';
import { SideNav } from './SideNav';
import { SideNavSlotContext } from './sideNavSlot';
import { TopNav } from './TopNav';
import { FocusBack, SearchLauncher, ViewBar } from './ViewBar';
import { ViewBarSlotContext } from './viewBarSlot';

// El aviso de una sesión con menos preguntas se carga solo cuando hay aviso (B11, 5.4). Si su archivo
// no llega, como sin red antes de que el service worker lo guarde, no se ve, pero la pantalla sigue
// El reloj del Pomodoro en la barra, aparte para no sumar al JavaScript inicial. Solo en pregrado, donde la barra tiene
// lugar. En el ENARM el Pomodoro vive en Repasar y la barra del teléfono ya va llena con la racha y el nivel
const pregradoBuild = isPregradoBuild();
const PomodoroPill = lazy(async () => ({
  default: (await import('@/features/pomodoro/PomodoroPill')).PomodoroPill,
}));
// El dueño del reloj del Pomodoro. Cierra la fase que termina, suena, notifica y anota sus minutos en cualquier
// pantalla. Va aparte por lo mismo que la pastilla, y si su archivo no llega la pantalla sigue
const PomodoroClock = lazy(() =>
  import('@/features/pomodoro/PomodoroClock').then(
    (module) => ({ default: module.PomodoroClock }),
    () => ({ default: () => null }),
  ),
);
// El pie de pregrado, con la Ayuda y los textos legales. Va al final de la pantalla, así que se baja aparte
const AppFooter = lazy(async () => ({ default: (await import('./AppFooter')).AppFooter }));
// Los avisos breves de showToast. Baja con el primero, y si su archivo no llega la pantalla sigue
const Toaster = lazy<ComponentType>(() =>
  import('@/ui/components/toast').then(
    (module) => ({ default: module.Toaster }),
    () => ({ default: () => null }),
  ),
);
const BankNoticeBanner = lazy(() =>
  import('@/features/shared/BankNoticeBanner').then(
    (module) => ({ default: module.BankNoticeBanner }),
    () => ({ default: () => null }),
  ),
);

/** Las pantallas de entrada que se ven sin el menú del alumno cuando no hay sesión */
const ENTRY_PATHS: readonly string[] = [
  accessLaneText.paths.signUp,
  accessLaneText.paths.signIn,
  accessLaneText.paths.forgot,
  // Crear contraseña del alumno migrado usa el mismo marco que Recuperar (lámina 1 del 16 de diciembre de 2026)
  migrationLaneText.paths.createPassword,
];
// En el teléfono la barra del visitante lleva Blog, Cursos, el carrito, Entrar y Crear cuenta. Para que quepan sin
// encimarse, ahí el logotipo se recorta a su isotipo, que es el primer cuadro de la imagen
const guestLogoMark = 'max-sm:w-[1.55rem] max-sm:object-cover max-sm:object-left';
// Con sesión se recorta igual, pero solo mientras corre un Pomodoro, que es cuando no cabe junto al buscador y el carrito
const timerLogoMark =
  'max-sm:group-has-[[data-pomodoro-short]]/bar:w-[1.55rem] max-sm:group-has-[[data-pomodoro-short]]/bar:object-cover max-sm:group-has-[[data-pomodoro-short]]/bar:object-left';

export function AppShell() {
  const theme = usePreferences((state) => state.theme);
  const role = usePreferences((state) => state.role);
  const database = usePreferences((state) => state.database);
  const setDatabase = usePreferences((state) => state.setDatabase);
  useApplyTheme(theme);
  useApplyAppearance(usePreferences((state) => state.appearance));
  const online = useOnlineStatus();
  const navigate = useNavigate();
  useFocusHeadingOnNavigation();
  // La bienvenida es una página aparte, sin navegación ni riel lateral
  const { pathname, search } = useLocation();
  const session = useSession();
  // Sin sesión, el aviso de privacidad, los términos y la baja de los recordatorios (B15) también van sin
  // navegación. La lista de pantallas públicas vive en screens.ts
  const legal = isPublicScreenPath(pathname);
  // Crear cuenta, entrar y recuperar la contraseña tampoco llevan el menú del alumno a quien todavía no entra
  // (rediseño de marca). Solo cambia el marco. La compuerta de acceso no se toca
  const accessEntry = ENTRY_PATHS.includes(pathname);
  // Completa tu registro, que pinta la compuerta de acceso en lugar de la pantalla, va con el marco de las de
  // entrada, sin barra ni dock. La condición es la misma con la que AccessGate la muestra
  const linked = useCloud((store) => store.state.status === 'linked');
  const signupRequired = useAccess((store) => store.signup.status === 'required');
  const completingSignup =
    linked && signupRequired && !legal && pathname !== screenPath('onboarding');
  // La portada de venta ocupa todo el ancho y pone sus propios márgenes (D-149). En /portada va igual con sesión
  const landing =
    (pregradoBuild && pathname === landingPath) ||
    (pathname === screenPath('home') && session.status === 'signed-out');
  const bare =
    completingSignup ||
    landing ||
    pathname === screenPath('onboarding') ||
    ((legal || accessEntry) && session.status === 'signed-out');
  // Las pantallas de entrada tampoco llevan barra. Traen su propio marco, con Volver a la portada y el botón de
  // modo oscuro abajo (rediseño de Ricardo del 14 de diciembre de 2026, láminas 32 a 36)
  const entry = completingSignup || (accessEntry && session.status === 'signed-out');
  // El catálogo público de pregrado, visto sin sesión, lleva su propia barra, sin el menú del alumno ni el dock
  const nav = navForRole(role);
  const light = nav.accountMenu === true;
  // Una dirección que no existe, vista sin sesión, lleva esa misma barra. Quien no ha entrado no ve el menú del alumno
  // (Inicio, Mis cursos, Estudio, el buscador) alrededor del aviso de que la página no existe
  const notFound = useMatches().some((match) => match.id === NOT_FOUND_ROUTE_ID);
  // Quien ya tiene su perfil abierto no pasa por la barra del visitante mientras se lee su sesión
  const sessionUserId = usePreferences((state) => state.sessionUserId);
  const opening = session.status === 'loading' && sessionUserId !== null;
  // La clase de muestra también, mientras no haya sesión. Ahí siguen a la vista Entrar y Crear cuenta
  const guestCatalog =
    light &&
    (isCatalogPath(pathname) || isLessonPath(pathname) || notFound) &&
    session.status !== 'ready' &&
    !opening;
  // En pregrado y en computadora, con sesión, no hay barra de arriba de lado a lado. Van el menú lateral, el mismo para
  // cada rol, y junto a él la barra del título de la vista (ViewBar).
  // El teléfono, las pantallas de entrada, la portada y quien no ha entrado siguen con su barra, y el ENARM con la suya
  const wide = useMediaQuery(DESKTOP_QUERY);
  const signedIn = session.status === 'ready' || session.status === 'demo-empty' || opening;
  const side = isFeatureEnabled('courseArea') && wide && signedIn && !bare && !entry;
  // La clase, el cuestionario, el examen, la sesión de repaso y el editor de tarjeta van en el marco de enfoque, sin menú
  // lateral ni dock y con una flecha para salir
  const focusExit = light && signedIn && !bare && !entry ? focusExitOf(pathname, search) : null;
  const navCollapsed = usePreferences((state) => state.navCollapsed);
  const focused = focusExit !== null;
  const [slotNode, setSlotNode] = useState<HTMLElement | null>(null);
  const slot = useMemo(
    // En el marco de enfoque no hay menú que ocupe lugar, así que la clase cabe como con el menú abatido
    () => (side ? { node: slotNode, collapsed: navCollapsed || focused } : null),
    [side, slotNode, navCollapsed, focused],
  );
  const [barNode, setBarNode] = useState<HTMLElement | null>(null);
  const viewBar = useMemo(() => (side ? { node: barNode } : null), [side, barNode]);
  // El pie con la Ayuda y los textos legales. Solo en pregrado y solo donde hay barra de la app, también la del visitante
  // en el catálogo, el carrito, el blog y el perfil del instructor. La portada trae su propio pie y las pantallas de
  // entrada y las que van sin navegación no llevan ninguno. Junto al menú lateral tampoco va, porque esos enlaces se abren
  // desde el perfil (lámina 4)
  const footer = light && (!bare || guestCatalog) && !landing && !entry && !side && !focused;
  // Cuando la primera copia de banderas del servidor llega a este navegador, la pantalla abierta se vuelve a montar con
  // ellas, sin aviso ni recarga. Leerla aquí también vuelve a pintar el marco, que lee sus propias banderas
  const screensRevision = useConfigUpdate((store) => store.screensRevision);
  // Las pantallas de entrada y las que la persona ya empezó a usar no se vuelven a montar, para no borrar lo que ya
  // escribió o eligió, como un cupón en el carrito, la reseña o el pago. La copia puede llegar tarde, cuando la primera
  // revisión falla y la nube reintenta. La pantalla que sigue ya abre con la copia, porque al cambiar de pantalla se
  // aplica lo pendiente. Las únicas banderas de las de entrada, Google y Apple, se pintan solas
  const screenInUse = useScreenInUse(pathname);
  const [outletRevision, setOutletRevision] = useState(screensRevision);
  if (!entry && !screenInUse && outletRevision !== screensRevision) {
    setOutletRevision(screensRevision);
  }
  // Mientras el banco es de demostración, un aviso global en lugar de etiquetas por pantalla (4.1). Con
  // el banco de la nube se va solo, sin que haga falta apagar demoBank (B11, 5.1)
  const sourceKind = useQuestionSourceKind();
  const demoBank = isFeatureEnabled('demoBank') && sourceKind === 'local' && !guestCatalog;
  const bankNotice = useBankNotice((state) => state.notice !== null);
  // Una vez que baja se queda montado, para que la región donde se leen los avisos ya exista con el que sigue
  const hasToasts = useToasts((state) => state.toasts.length > 0);
  const [toasterOn, setToasterOn] = useState(false);
  if (hasToasts && !toasterOn) setToasterOn(true);

  return (
    <div
      data-focus-frame={focused || undefined}
      className={cn('min-h-dvh text-fg', side && 'flex')}
    >
      <a
        href="#contenido"
        className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-fg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t.app.skipToContent}
      </a>

      {side && !focused ? (
        <SideNav nav={nav} home={HOME_BY_ROLE[role]} slotRef={setSlotNode} />
      ) : null}

      {/* La barra pizarra de la portada, por dentro (D-150). El logo blanco, el buscador que lleva a
          Buscar tarjetas, las secciones en línea con Más, la racha y el chip del alumno. En el
          teléfono quedan el logo y los chips, y el menú va en el dock de abajo. La portada trae su
          propia barra con la marca (D-149), así que aquí no va otra */}
      {landing || entry || side ? null : (
        <header
          // Con esta marca, sideNav.css sabe que aquí la barra se suelta cuando hay muy poca altura
          data-phone-bar={light || undefined}
          className={cn(
            'glass sticky top-0 z-20',
            light
              ? 'border-b border-line text-topbar-fg short:relative'
              : '[--enarm-surface:var(--enarm-slate)] text-slate-fg',
          )}
        >
          <div
            className={cn(
              // A menos de 360 px (un zoom de 200%) la barra se aprieta para que quepan el botón de tema y el chip
              'group/bar mx-auto flex min-h-14 w-full max-w-content items-center gap-3 px-5 py-1.5 max-[359px]:gap-2 max-[359px]:px-3 lg:gap-4 lg:px-8',
              !bare && 'lg:min-h-topbar',
            )}
          >
            {focusExit ? <FocusBack exit={focusExit} className="-ml-3" /> : null}
            <Link
              to={HOME_BY_ROLE[role]}
              // En la barra clara de pregrado se toca en 44 px de alto
              className={cn('shrink-0 rounded-sm', light && 'inline-flex min-h-11 items-center')}
            >
              {/* Sobre la pizarra va siempre la versión con letras blancas. En la barra clara de pregrado
                  va la de letras marino y, en tema oscuro, la blanca */}
              {light ? (
                <>
                  <img
                    src={logoUrl}
                    alt={t.app.logoAlt}
                    width={148}
                    height={32}
                    className={cn(
                      'h-6 w-auto sm:h-7 dark:hidden',
                      guestCatalog ? guestLogoMark : timerLogoMark,
                    )}
                  />
                  <img
                    src={logoDarkUrl}
                    alt={t.app.logoAlt}
                    width={148}
                    height={32}
                    className={cn(
                      'hidden h-6 w-auto sm:h-7 dark:block',
                      guestCatalog ? guestLogoMark : timerLogoMark,
                    )}
                  />
                </>
              ) : (
                <img
                  src={logoDarkUrl}
                  alt={t.app.logoAlt}
                  width={148}
                  height={32}
                  className="h-6 w-auto sm:h-7"
                />
              )}
            </Link>
            {guestCatalog ? (
              <GuestNav lost={notFound} />
            ) : bare || focused ? (
              <div className="ml-auto flex shrink-0 items-center">
                {/* La barra clara lleva su propio botón de tema */}
                <ThemeToggle tone={light ? 'light' : 'slate'} />
              </div>
            ) : (
              <>
                <form
                  role="search"
                  className={cn(
                    'hidden min-w-0 flex-[0_1_15rem] items-center gap-2 rounded-full px-3.5 lg:flex',
                    light ? 'bg-muted' : 'bg-white/12',
                  )}
                  onSubmit={(event) => {
                    event.preventDefault();
                    const query = new FormData(event.currentTarget).get('q');
                    const q = typeof query === 'string' ? query.trim() : '';
                    void navigate(
                      q
                        ? `${screenPath('explore')}?q=${encodeURIComponent(q)}`
                        : screenPath('explore'),
                    );
                  }}
                >
                  <Search
                    aria-hidden
                    className={cn('size-4 shrink-0', light ? 'text-fg-muted' : 'text-slate-muted')}
                  />
                  <input
                    type="search"
                    name="q"
                    aria-label={t.nav.search}
                    placeholder={t.nav.searchPlaceholder}
                    className={cn(
                      'min-h-10 min-w-0 flex-1 bg-transparent text-sm outline-none',
                      light
                        ? 'text-fg placeholder:text-fg-muted'
                        : 'text-slate-fg placeholder:text-slate-muted',
                    )}
                  />
                </form>
                <TopNav nav={nav} />
                <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
                  <CartBadgeSlot />
                  {session.status === 'ready' && pregradoBuild ? (
                    <Suspense fallback={null}>
                      <PomodoroPill userId={session.user.id} light={light} />
                    </Suspense>
                  ) : null}
                  {/* En computadora el buscador va en la barra del título o en el campo de al lado */}
                  {light && !wide && signedIn ? <SearchLauncher nav={nav} /> : null}
                  <ThemeToggle tone={light ? 'light' : 'slate'} />
                  <HeaderStats
                    light={light}
                    renderAccount={
                      light ? (user) => <AccountMenu nav={nav} user={user} /> : undefined
                    }
                  />
                </div>
              </>
            )}
          </div>
        </header>
      )}

      {/* Junto al menú lateral, lo demás es una columna. Sin él esta caja no existe para el diseño */}
      <div className={side ? 'flex min-w-0 flex-1 flex-col' : 'contents'}>
        {/* Un solo aviso global en una línea delgada (4.1 del plan, D-121). Con el banco de
          demostración dice Versión de demostración y se va con el banco real. Con la base de
          demostración dice además Datos simulados para toda la pantalla (D-078), en la misma línea
          para no apilar dos avisos, y la región conserva ese nombre */}
        {database === 'demo' || (demoBank && !bare) ? (
          <section
            aria-label={database === 'demo' ? t.labels.simulatedData : t.labels.demoVersion}
            className={cn(
              // En el teléfono el botón de volver pasa abajo y el renglón de arriba toma aire
              'flex min-h-8 flex-wrap items-center justify-center gap-x-3 border-b px-4 pt-1 text-xs sm:pt-0 sm:text-sm',
              database === 'demo'
                ? 'border-sim-line bg-sim text-sim-fg'
                : 'border-demo-line bg-demo text-demo-fg',
            )}
          >
            {/* Sin sesión no hay aviso del banco */}
            {demoBank && !bare ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <Info aria-hidden className="size-3.5 shrink-0 sm:size-4" />
                <span className="font-semibold">{t.labels.demoVersion}</span>
                {database === 'demo' ? null : (
                  <span className="sr-only sm:not-sr-only sm:truncate">
                    {t.labels.demoVersionHint}
                  </span>
                )}
              </span>
            ) : null}
            {database === 'demo' ? (
              <>
                <span className="flex min-w-0 items-center gap-1.5">
                  <FlaskConical aria-hidden className="size-3.5 shrink-0 sm:size-4" />
                  <span className="font-semibold">{t.labels.simulatedData}</span>
                  <span className="sr-only sm:not-sr-only sm:truncate">{t.database.banner}</span>
                </span>
                <button
                  type="button"
                  className="min-h-8 shrink-0 rounded-sm px-1 font-semibold underline underline-offset-4"
                  onClick={() => {
                    setDatabase('real');
                  }}
                >
                  {t.database.backToReal}
                </button>
              </>
            ) : null}
          </section>
        ) : null}

        {online ? null : (
          <div
            role="status"
            className={`flex items-center justify-center gap-2 border-b border-line bg-warning-soft px-4 py-2 text-sm text-warning`}
          >
            <WifiOff aria-hidden className="size-4" />
            {t.offlineBanner}
          </div>
        )}

        {/* Una región viva siempre presente para que el aviso se anuncie al llegar. Con aria-live y no
          con role status, para no sumar un estado vacío a cada pantalla */}
        <div aria-live="polite" aria-atomic="true">
          {bankNotice ? (
            <Suspense fallback={null}>
              <BankNoticeBanner />
            </Suspense>
          ) : null}
        </div>
        <RecoveryRedirect />
        {/* El aviso general que prende el admin. Va primero, arriba de los demás avisos. Baja aparte y sin la función en
          el servidor no pinta nada. Solo en pregrado, la parte del ENARM está en pausa y no pregunta nada nuevo */}
        {pregradoBuild ? <SiteNoticeLauncher /> : null}
        <OtherDeviceNotice />
        <DeviceLimitNotice />
        <DeviceBlockNotice />
        <OAuthErrorNotice />
        <ConfigUpdateNotice />
        <NoticeUpdateNotice />
        {/* La mudanza de la demo de GitHub Pages (B17). Sin las variables del build no pinta ni baja nada */}
        <MovedNoticeLauncher />
        {/* La encuesta de los primeros días (B18). Solo baja algo para un alumno con la nube, fuera de estudiar */}
        <SurveyNoticeLauncher />
        <OrganizationSync />
        {/* Una sola vez para toda la app, fuera de la barra, que algunas pantallas no llevan */}
        {session.status === 'ready' ? (
          <Suspense fallback={null}>
            <PomodoroClock session={session} />
          </Suspense>
        ) : null}

        {/* Con el pie, el lugar del dock del teléfono lo deja libre esta caja y no el contenido, para que el pie quede
          arriba del dock. Si el pie no llega a bajar, el contenido tampoco queda tapado */}
        <div
          className={cn(
            'group/page',
            side && 'flex flex-1 flex-col',
            footer &&
              !guestCatalog &&
              'pb-[calc(var(--spacing-nav)+env(safe-area-inset-bottom))] lg:pb-0',
          )}
        >
          <main
            id="contenido"
            tabIndex={-1}
            className={
              landing || entry || side
                ? // Junto al menú lateral los márgenes los pone la caja de abajo, para que la barra del título llegue de lado
                  // a lado
                  cn('flex w-full flex-col outline-none', side && 'flex-1')
                : guestCatalog
                  ? 'mx-auto flex w-full max-w-content flex-col gap-6 px-5 pt-6 pb-10 outline-none lg:px-8 lg:pt-8'
                  : bare
                    ? `mx-auto flex ${pathname === screenPath('onboarding') ? 'max-w-content' : 'max-w-5xl'} flex-col gap-4 px-4 pt-6 pb-10 outline-none`
                    : footer
                      ? // Los paneles ocupan todo el ancho y ponen sus propios márgenes (PanelFrame)
                        'mx-auto flex w-full max-w-content flex-col gap-6 px-5 pt-6 pb-6 outline-none has-data-panel-frame:max-w-none has-data-panel-frame:p-0 lg:px-8 lg:pt-8 lg:pb-10'
                      : // Los márgenes de la portada, 1280 px de ancho con 32 px a los lados (D-150)
                        'mx-auto flex w-full max-w-content flex-col gap-6 px-5 pt-6 pb-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+1.5rem)] outline-none lg:px-8 lg:pt-8 lg:pb-10'
            }
          >
            {/* Segundo factor del equipo y registro de Google por completar (B9) */}
            {side ? (
              <ViewBar
                nav={nav}
                user={session.status === 'ready' ? session.user : null}
                slotRef={setBarNode}
                exit={focusExit}
                extra={
                  session.status === 'ready' ? (
                    <Suspense fallback={null}>
                      <PomodoroPill userId={session.user.id} light />
                    </Suspense>
                  ) : null
                }
              />
            ) : null}
            {/* La caja está siempre, aunque sin menú lateral no exista para el diseño. Así, al cambiar el ancho de la
                ventana la pantalla no se vuelve a montar ni pierde lo que se estaba escribiendo */}
            <SideNavSlotContext value={slot}>
              <ViewBarSlotContext value={viewBar}>
                <div
                  className={
                    side
                      ? // Los paneles de administración y del instructor ponen sus propios márgenes (PanelFrame). La clase, que no
                        // lleva menú, toma 1440 px con sus márgenes
                        'mx-auto flex w-full max-w-content flex-1 flex-col gap-6 px-8 pt-6 pb-10 has-data-panel-frame:max-w-none has-data-panel-frame:p-0 has-data-lesson-frame:max-w-360 has-data-lesson-frame:px-6'
                      : 'contents'
                  }
                >
                  <AccessGate>
                    <Outlet key={outletRevision} />
                  </AccessGate>
                </div>
              </ViewBarSlotContext>
            </SideNavSlotContext>
          </main>
          {footer ? (
            // En los paneles el pie va dentro del contenido. Aquí abajo empujaría el menú, que no se debe mover
            <div className="group-has-data-panel-frame/page:hidden">
              <Suspense fallback={null}>
                <AppFooter />
              </Suspense>
            </div>
          ) : null}
        </div>
      </div>

      {bare || guestCatalog || side || focused ? null : (
        <BottomNav nav={nav} user={session.status === 'ready' ? session.user : null} />
      )}
      {/* Que la app ya abre sin conexión solo se le dice a quien ya está dentro. A quien visita la portada o la tienda
          sin cuenta no le sirve */}
      <PwaUpdatePrompt offlineReadyNotice={session.status === 'ready'} />
      {toasterOn ? (
        <Suspense fallback={null}>
          <Toaster />
        </Suspense>
      ) : null}
      <SyncVersionNotice />
      <SignOutLauncher signedOut={pregradoBuild && session.status === 'signed-out'} />
      {/* El recorrido guiado (B15). Solo esto va en el JavaScript inicial, el recorrido se baja al empezar */}
      <TourLauncher userId={session.status === 'ready' ? session.user.id : null} />
    </div>
  );
}

/** Lo que tarda en asentarse una pantalla que lee sus datos */
const HEADING_WAIT_MS = 3_000;

/**
 * Al cambiar de pantalla sube la página y mueve el foco al título, para teclado y lector de pantalla (4.8). Con Atrás y
 * Adelante la posición es la que devuelve el navegador, y con un ancla la que pide el enlace. En pregrado lo sigue un momento,
 * porque la pantalla que lee sus datos pinta su título después o lo cambia por otro al terminar, y ahí el foco se perdía.
 * Deja de hacerlo en cuanto la persona lleva el foco a otra parte
 */
function useFocusHeadingOnNavigation() {
  const { pathname, hash } = useLocation();
  const back = (useNavigationType() as string) === 'POP';
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const findHeading = () => document.querySelector<HTMLElement>('#contenido h1');
    if (!back && !hash) document.documentElement.scrollTop = 0;
    findHeading()?.focus({ preventScroll: !hash });
    const content = document.getElementById('contenido');
    if (!pregradoBuild || !content) return;
    let expected = document.activeElement;
    const observer = new MutationObserver(() => {
      const now = document.activeElement;
      // Si el título con el foco se quitó, el foco cae en el body
      if (now !== expected && now !== document.body) {
        observer.disconnect();
        return;
      }
      const heading = findHeading();
      if (!heading || heading === now) return;
      heading.focus({ preventScroll: true });
      expected = document.activeElement;
    });
    observer.observe(content, { childList: true, subtree: true });
    const timer = window.setTimeout(() => {
      observer.disconnect();
    }, HEADING_WAIT_MS);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
    // Solo al cambiar de pantalla. Un cambio de parámetros o de ancla en la misma no mueve nada
    // eslint-disable-next-line react-hooks/exhaustive-deps -- back y hash se leen del cambio de pathname
  }, [pathname]);
}
