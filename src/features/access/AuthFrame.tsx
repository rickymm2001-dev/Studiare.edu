// Marco de las pantallas de entrada (rediseño de Ricardo del 14 de diciembre de 2026, láminas 32 a 36). Sin barra
// superior. Arriba el isotipo, el título y una explicación. En crear cuenta y entrar (split) eso va a la izquierda
// con las dos pestañas, una raya marino en medio y el formulario a la derecha. En recuperar y en los pasos del
// código (single) todo va en una columna al centro. Abajo, Volver a la portada y el botón de modo oscuro con su
// texto. En el teléfono todo baja a una columna. Solo es presentación, la compuerta de acceso no se toca.
// Ricardo lo ajustó en las láminas 1 a 3 del 28 de diciembre de 2026. Las pestañas van en una sola píldora y el botón de
// modo oscuro lleva su marco redondo con el icono a la izquierda
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { ThemeToggle } from '@/app/layout/ThemeToggle';
import { screenPath } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import logoDarkUrl from '@/assets/brand/studiare-logo-dark.png';
import logoUrl from '@/assets/brand/studiare-logo.png';
import { t } from '@/i18n/core';
import { accessLaneText } from '@/i18n/lanes/access';
import { shellNavText } from '@/i18n/lanes/shellNav';
import './authFrame.css';

const frame = accessLaneText.frame;
const mark = { backgroundImage: `url(${logoUrl})` } as CSSProperties;
const markDark = { backgroundImage: `url(${logoDarkUrl})` } as CSSProperties;

export function AuthFrame({
  layout,
  title,
  documentTitle,
  lead,
  tab,
  note,
  compact = false,
  homeLink = true,
  children,
}: {
  layout: 'split' | 'single';
  /** El h1 de la pantalla. Recibe el foco al navegar */
  title: string;
  /** El título de la pestaña del navegador, si es distinto del h1 */
  documentTitle?: string;
  /** La explicación bajo el título. Respeta sus saltos de línea */
  lead?: string;
  /** La pestaña activa. Sin ella no se pintan las pestañas */
  tab?: 'signUp' | 'signIn';
  /** Una nota chica bajo las pestañas */
  note?: ReactNode;
  /** Menos aire, para un formulario largo que debe caber sin desplazarse mucho */
  compact?: boolean;
  /** false cuando la portada volvería a pintar la misma pantalla, como en Completa tu registro */
  homeLink?: boolean;
  children: ReactNode;
}) {
  const tabs = [
    { id: 'signUp', to: accessLaneText.paths.signUp, label: frame.signUpTab },
    { id: 'signIn', to: accessLaneText.paths.signIn, label: frame.signInTab },
  ] as const;
  return (
    <div className="ax" data-layout={layout} data-compact={compact || undefined}>
      <title>{t.app.documentTitle(documentTitle ?? title)}</title>
      <div className="ax__stage">
        <header className="ax__brand">
          {/* En tema oscuro va el isotipo de la versión clara del logo, que sí se distingue del fondo */}
          <span className="ax__mark" style={mark} aria-hidden />
          <span className="ax__mark ax__mark--dark" style={markDark} aria-hidden />
          <h1 tabIndex={-1} className="ax__title">
            {title}
          </h1>
          {lead ? <p className="ax__lead">{lead}</p> : null}
          {tab ? (
            <nav aria-label={frame.tabsLabel} className="ax__tabs">
              {tabs.map((item) => (
                <Link
                  key={item.id}
                  to={item.to}
                  aria-current={item.id === tab ? 'page' : undefined}
                  className="ax__tab"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          ) : null}
          {note ? <p className="ax__note">{note}</p> : null}
        </header>
        {layout === 'split' ? <span className="ax__rule" aria-hidden /> : null}
        <div className="ax__form">{children}</div>
      </div>
      <footer className="ax__foot">
        {homeLink ? (
          <Link to={screenPath('home')} className="ax__home">
            {frame.backHome}
          </Link>
        ) : null}
        {/* Quien no puede entrar no tiene otro camino a soporte. La Ayuda es pública y solo existe en pregrado */}
        {isPregradoBuild() ? (
          <Link to={shellNavText.paths.help} className="ax__home">
            {frame.help}
          </Link>
        ) : null}
        <div className="ax__theme">
          <ThemeToggle tone="light" caption={{ toDark: frame.darkOn, toLight: frame.darkOff }} />
        </div>
      </footer>
    </div>
  );
}
