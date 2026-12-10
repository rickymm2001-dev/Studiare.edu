// Dónde sirve Playwright el build de pregrado con la nube simulada. Lo comparten playwright.pregrado.config.ts, que
// lo construye, y los ayudantes de estas pruebas. Corre en el puerto siguiente al de la nube de siempre (4175, o el
// que dé PW_PORT_OFFSET). Con el desplazamiento de 10 en 10 nunca cae en el juego de otra copia del repositorio
import { loopbackUrl, testPorts } from '../../../../server/src/testPorts.ts';

export const PREGRADO_PREVIEW_PORT = testPorts(process.env).cloudPreview + 1;
export const PREGRADO_PREVIEW_URL = loopbackUrl(PREGRADO_PREVIEW_PORT);
