// Pages Function de la ficha pública de un curso, /cursos/<curso> (contentLaneText.paths.subject). Cloudflare Pages la
// publica sola con el sitio porque vive en la carpeta functions de la raíz, tanto con la conexión de Git del proyecto
// como con wrangler pages deploy. Solo esta ruta invoca la función: Pages arma _routes.json con /cursos/* y lo demás del
// sitio, el service worker incluido, se sirve como siempre sin pasar por aquí. Lo que hace y sus reglas están en
// functions/_lib/courseLinkPreview.ts
import {
  courseLinkPreview,
  type CoursePreviewContext,
  type Rewriter,
} from '../_lib/courseLinkPreview.ts';

/** HTMLRewriter es un global de Cloudflare. Se toma así para no declarar un global en los tipos del repositorio */
const createRewriter = (): Rewriter =>
  new (globalThis as unknown as { HTMLRewriter: new () => Rewriter }).HTMLRewriter();

/** Solo GET. HEAD, POST y cualquier otro método van directo a los archivos del sitio */
export const onRequestGet = (context: CoursePreviewContext): Promise<Response> =>
  courseLinkPreview(context, { createRewriter });
