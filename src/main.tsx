import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { installErrorReporter } from './app/errorReporter';
import { installModuleRecovery } from './app/moduleRecovery';
import { watchPageUse } from './app/pageUse';
import { applyWaitingVersionOnOpen } from './app/updateNotice';
import { noteRecoveryLinkInUrl } from './data/cloud/recovery';
// Fuentes servidas desde la app para que funcionen sin conexión (D-061)
import '@fontsource-variable/inter';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource-variable/lexend';
import '@fontsource-variable/source-serif-4';
import './index.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('No existe el elemento raíz #root en index.html');
}

// Si una versión nueva ya estaba esperando, entra ahora, antes de que la persona empiece a usar la anterior. Antes que nada
// se empieza a oír si ya la usa. Lee la dirección, así que va antes de que alguien la limpie (src/app/autoUpdate.ts)
watchPageUse();
applyWaitingVersionOnOpen();

// El enlace de recuperación del correo trae el token en la dirección. Se anota antes de que el router o el SDK la
// toquen, y antes de pintar nada
noteRecoveryLinkInUrl(window.location.href);

// Escucha los errores desde el principio. Los manda solo con el permiso del alumno (D-107)
installErrorReporter();

// Si un archivo de la app no baja y hay una versión nueva, pasa a ella (src/app/moduleRecovery.ts)
installModuleRecovery();

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
