# La clase como centro

Diseño técnico de la etapa 3 del replanteo (`docs/REPLANTEO_ESTRUCTURA.md`). La pantalla de clase reúne video, temario, apuntes, tarjetas y cuestionario. Las mismas herramientas siguen sirviendo sueltas en Estudio.

## Decisiones

- En computadora el video no es pestaña, es el centro fijo. A su derecha va un panel con pestañas Temario, Apuntes y Tarjetas. El cuestionario va debajo del video a todo el ancho. Así el alumno escribe sin dejar de ver al maestro
- En teléfono y tableta vertical el video queda fijo arriba y debajo van las pestañas Clase, Apuntes, Tarjetas, Cuestionario y Temario
- Sin acceso no se monta el reproductor. El panel muestra solo el temario con candados y, si el alumno ya tenía apuntes o tarjetas de esa clase, un enlace para abrirlos en Estudio
- Las fallas del cuestionario se vuelven tarjetas solas, con aviso y opción de deshacer, y respetan el ajuste `errorsToReview`
- Cuando vence el acceso no se borra nada. Apuntes, tarjetas y minutos son del alumno. Solo se pierde saltar al minuto
- Sin tabla nueva y sin migración en la base. `DB_VERSION` de Dexie se queda igual. Todos los campos nuevos son opcionales

## Tiempo del video

- `src/features/video/playerBridge.ts` ya lee `timeupdate` y tiene `seek()`. `LessonPlayer.tsx` solo lo conecta con `progressTracking` y el segundo no sale del componente
- El puente se conecta siempre que no sea el respaldo de YouTube. El progreso se sigue enviando solo con `progressTracking`
- El tiempo vive en una ref, nunca en estado de React
- Con YouTube, en demo sin puente, o si Bunny no manda `timeupdate`, guardar el minuto se apaga y explica por qué
- No cambia la CSP ni la Edge Function. No está probado contra un Bunny real

Contrato (`src/features/video/useLessonClock.ts`)

```ts
export interface LessonMoment { part: number; seconds: number }
export interface LessonClock {
  /** null si el reproductor no informa el tiempo */
  now(): LessonMoment | null;
  /** Salta al minuto. Si la parte es otra, cambia de parte y salta al estar listo */
  seek(moment: LessonMoment): void;
  /** Si hay reproductor que informe el tiempo. Reactivo */
  available: boolean;
}
export function LessonClockProvider(props: { children: ReactNode }): JSX.Element;
export function useLessonClock(): LessonClock; // fuera del proveedor devuelve un reloj apagado
```

`LessonPlayer` se registra en el proveedor si existe. Sin proveedor se comporta como hoy.

## Datos

IDs fijos con `stableUlid`, como `errorIds` en `errorCards.ts`, con la clave del dueño de `errorOwnerKey`. Dos dispositivos llegan al mismo registro.

- Mazo raíz «Mis cursos»
- Mazo del curso (`blockId`), hijo del raíz
- Mazo de la clase (`lessonId`), hijo del de curso
- Apunte de la clase (`lessonId`), que usa el mazo de la clase

Campos nuevos, todos opcionales

- `DeckSchema`. `course?: { blockId: uuid, lessonId: uuid | null, title: string }`
- `OutlineSchema`. `lesson?: { lessonId: uuid, blockId: uuid, courseTitle: string, lessonTitle: string }` y `moments?: Record<IdSchema, { part: int, seconds: int }>` (línea → minuto)
- `NoteBaseShape`. `lessonAt?: { lessonId: uuid, part: int, seconds: int }`

El minuto no va como texto dentro de la línea, porque `convertLine` parte la línea en los primeros dos puntos. El apunte lleva `subject { kind: 'free', name: materia }` para que sus tarjetas salgan etiquetadas con la materia.

Contrato (`src/data/usecases/lessonStudy.ts`)

```ts
export interface LessonContext {
  lessonId: string; blockId: string;
  courseTitle: string; lessonTitle: string; subjectName: string;
}
export function lessonStudyIds(ownerKey: string, ctx: Pick<LessonContext, 'blockId' | 'lessonId'>):
  { rootDeckId: string; courseDeckId: string; lessonDeckId: string; outlineId: string };
export function ensureCourseDecks(ctx: LessonContext): Promise<{ courseDeckId: string; lessonDeckId: string }>;
export function ensureLessonOutline(ctx: LessonContext): Promise<Outline>;
export function saveLessonCard(ctx: LessonContext, draft: ManualNoteDraft, at: LessonMoment | null): Promise<SaveResult>;
export function setMoment(outlineId: string, nodeId: string, at: LessonMoment | null): Promise<void>;
export function queueQuizMistakes(ctx: LessonContext, quiz: { id: string; title: string }, mistakes: QuizMistake[]):
  Promise<{ created: string[] }>;
export function undoQuizMistakes(noteIds: string[]): Promise<void>;
/** Lo que el alumno ya tiene de esa clase, sin crear nada. Sirve para la vista sin acceso */
export function findLessonStudy(ctx: Pick<LessonContext, 'blockId' | 'lessonId'>):
  Promise<{ outlineId: string | null; deckId: string | null; cardCount: number }>;
```

Motor puro `src/engines/lessonMoments.ts`. Podar minutos de líneas borradas, ordenar y dar formato (reusa `formatClock`).

Tarjeta por falla. Básica. Frente con el enunciado y sus opciones, reverso con la respuesta correcta y la explicación. `sourceGuid = quiz:<questionId>` e ID fijo para que reintentar no duplique. `origin: 'imported'` con `sourceTitle` del cuestionario. No usa «Mis errores», que depende del banco del ENARM. La respuesta correcta solo llega del servidor después de calificar con acceso vigente.

## Pantalla

Nuevos en `src/features/lesson/`

- `LessonWorkspace.tsx`. Rejilla y pestañas responsivas
- `LessonSyllabusPanel.tsx`, `LessonNotesPanel.tsx` (carga diferida, TipTap solo al abrir Apuntes), `LessonCardsPanel.tsx`
- `lessonStudyActions.ts`. `addCard(draft, at)` y `addNoteLine(text, at)`, las mismas acciones que usará la transcripción

Se adaptan

- `LessonScreen.tsx`. Se reemplaza `LessonPageView`. Lee `?t=` y `?parte=` para saltar al minuto
- `lessonView.ts`. `blockId` y `syllabus` en `LessonPage`
- `OutlineEditor.tsx`. Props opcionales `stickyTop`, `onActiveLine(nodeId)` y `lineAside(nodeId)`
- Campos de tarjeta de `DeckEditorDialog` a un `NoteDraftFields.tsx` compartido
- `QuizResultView.tsx`, `OutlinesList.tsx` (agrupa por curso, con sección «Sueltos»), `OutlinePage.tsx` («Ir a la clase» y minutos como enlaces)

## Hueco para la transcripción

Cuarta pestaña del panel, tras la bandera `lessonTranscript`, sin construir.

```ts
interface TranscriptSegment { id: string; start: number; end: number; text: string }
type LoadTranscript = (lessonId: string, part: number) =>
  Promise<{ ok: true; segments: TranscriptSegment[]; corrected: boolean }
        | { ok: false; reason: 'none' | 'no_access' | 'failed' }>;
```

La sirve una función del servidor que revise `has_access`. Seleccionar texto emite `onExtract({ lessonId, part, start, end, text, target: 'card' | 'notes' })`, que llama a las acciones de `lessonStudyActions.ts`.

## Orden

1. Datos (esquemas, motor de minutos, casos de uso) y reproductor (reloj), en paralelo
2. Pantalla de clase sobre esos contratos
3. Cuestionario a tarjeta y Estudio agrupado por curso

## Riesgos

- Arranque de 300 KB. La ruta ya es diferida y TipTap carga solo al abrir Apuntes
- Video fijo con teclado abierto en iOS y pantalla completa que tapa el panel
- Pestañas con el patrón de WAI-ARIA, botones «Ir al minuto» y región viva para «Minuto guardado»
- Una versión vieja de la app rechaza registros con los campos nuevos. Hoy no hay alumnos de pregrado en la app nueva
