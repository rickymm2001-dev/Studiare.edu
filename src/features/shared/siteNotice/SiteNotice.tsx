// El aviso general, arriba de toda la app. Lo prende el admin desde Configuración y lo ve cualquiera, con sesión o sin
// ella. Se pregunta al abrir la app y después cada cinco minutos como mucho, solo con la pestaña a la vista. Si el
// servidor todavía no tiene la función, o la nube no está configurada, no se pinta nada y no se vuelve a preguntar. Si
// falla la red tampoco se pinta nada, y se intenta hasta la siguiente vuelta. Quien lo cierra deja de verlo en esa
// pestaña, y si el admin cambia el texto vuelve a salir. SiteNoticeLauncher lo carga con lazy
import { useEffect, useState } from 'react';
import { readSiteNotice, type SiteNotice as Notice, type SiteNoticeRead } from '@/data/siteNotice';
import { SiteNoticeStrip } from './SiteNoticeStrip';

/** Cada cuánto se vuelve a preguntar, como mucho */
export const SITE_NOTICE_REFRESH_MS = 5 * 60_000;

const DISMISSED_KEY = 'studiare.siteNotice.closed';

function readDismissed(): string | null {
  try {
    return window.sessionStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

function writeDismissed(text: string): void {
  try {
    window.sessionStorage.setItem(DISMISSED_KEY, text);
  } catch {
    // Sin almacenamiento, el aviso queda cerrado solo hasta recargar
  }
}

export function SiteNotice({
  read = readSiteNotice,
  className = '',
}: {
  read?: () => Promise<SiteNoticeRead>;
  className?: string;
}) {
  const [notice, setNotice] = useState<Notice | null>(null);
  // El texto del aviso que se cerró. Uno con otro texto vuelve a salir
  const [dismissed, setDismissed] = useState<string | null>(readDismissed);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    // Espera la siguiente vuelta. Con la pestaña oculta no pregunta, vuelve a esperar
    function wait(): void {
      timer = window.setTimeout(() => {
        if (document.visibilityState === 'hidden') wait();
        else void ask();
      }, SITE_NOTICE_REFRESH_MS);
    }
    async function ask(): Promise<void> {
      const result = await read();
      if (stopped) return;
      // Sin la función en el servidor no tiene caso volver a preguntar en esta visita
      if (result.status === 'missing') return;
      // Con una falla se queda lo que ya se veía
      if (result.status === 'ok') setNotice(result.notice.enabled ? result.notice : null);
      wait();
    }
    void ask();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [read]);

  if (notice === null || dismissed === notice.text) return null;
  return (
    <SiteNoticeStrip
      text={notice.text}
      tone={notice.tone}
      className={className}
      onDismiss={() => {
        writeDismissed(notice.text);
        setDismissed(notice.text);
        // El botón desaparece. El foco pasa al contenido para que teclado y lector de pantalla no se pierdan
        document.getElementById('contenido')?.focus();
      }}
    />
  );
}
