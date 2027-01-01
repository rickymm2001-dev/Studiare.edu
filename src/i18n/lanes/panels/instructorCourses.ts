// Textos de Mis cursos del instructor. La lista, la página de un curso, mover y subir varias clases.
// panels.ts los compone, así que se leen igual que antes desde t.lanes.panels.instructor
import { listOf } from './listOf';

export const instructorCoursesText = {
  // Enviar de una vez todo lo que sigue en borrador de un curso
  submitAll: {
    button: 'Enviar todo a aprobación',
    title: 'Enviar todo a aprobación',
    body: (lessons: number, units: number, course: boolean) => {
      const parts = [
        ...(lessons > 0 ? [`${lessons} ${lessons === 1 ? 'clase' : 'clases'}`] : []),
        ...(units > 0 ? [`${units} ${units === 1 ? 'unidad' : 'unidades'}`] : []),
        ...(course ? ['el curso'] : []),
      ];
      const list =
        parts.length > 1
          ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1] ?? ''}`
          : (parts[0] ?? '');
      return `Se va a enviar al administrador todo lo que sigue en borrador, que es ${list}. Lo que ya está pendiente, publicado o escondido no se toca. Si algo no se puede enviar, se salta junto con lo que depende de él, lo demás sí se envía y al final te digo qué faltó y por qué.`;
    },
    confirm: 'Sí, enviar todo',
    working: 'Enviando',
    done: (sent: number) =>
      sent === 1
        ? 'Se envió 1 elemento a aprobación. Se publica cuando el administrador lo apruebe.'
        : `Se enviaron ${sent} elementos a aprobación. Se publican cuando el administrador los apruebe.`,
    lesson: (title: string) => `la clase ${title}`,
    unit: (title: string) => `la unidad ${title}`,
    course: (title: string) => `el curso ${title}`,
    // Un solo aviso al final. Cuántos se enviaron, cuáles no y por qué, y cuáles se saltaron por depender de esos
    partial: (
      sent: number,
      failed: readonly { what: string; why: string }[],
      skipped: readonly string[],
    ) => {
      const head =
        sent === 0
          ? 'No se envió nada a aprobación.'
          : sent === 1
            ? 'Se envió 1 elemento a aprobación.'
            : `Se enviaron ${sent} elementos a aprobación.`;
      const fails = failed.map((item) => `No se pudo enviar ${item.what}. ${item.why}`);
      const list =
        skipped.length > 1
          ? `${skipped.slice(0, -1).join(', ')} y ${skipped[skipped.length - 1] ?? ''}`
          : (skipped[0] ?? '');
      const skip =
        skipped.length === 0
          ? []
          : [
              `Por eso ${skipped.length === 1 ? 'tampoco se envió' : 'tampoco se enviaron'} ${list}.`,
            ];
      return [head, ...fails, ...skip].join(' ');
    },
  },
  // Mover a cualquier posición de una vez, y una clase a otra unidad
  move: {
    button: 'Mover',
    lessonFor: (title: string) => `Mover la clase ${title} a otra posición o unidad`,
    lessonGroup: (title: string) => `Mover la clase ${title}`,
    blockGroup: (title: string) => `Mover la unidad ${title}`,
    lessonPosition: 'Posición en la unidad',
    blockPosition: 'Posición en el curso',
    positionOption: (place: number, count: number) => `${String(place)} de ${String(count)}`,
    unitLabel: 'Unidad',
    apply: 'Mover',
    toEndNote: 'En la otra unidad la clase queda al final. Después la acomodas donde quieras.',
    publishedNote:
      'Una clase publicada o escondida no se cambia de unidad desde aquí, porque cambiaría lo que ya compraron los alumnos. Si hace falta, pídeselo al administrador.',
    busyNote:
      'Esta clase tiene cambios sin guardar o un video subiendo. Guarda o espera a que termine para pasarla a otra unidad.',
    lessonMoved: (unit: string) => `La clase pasó a ${unit} y quedó al final.`,
    // Para el administrador, que sí cambia de unidad lo publicado. Quien compró una unidad ve sus clases, así que se
    // confirma antes. Quien compró el curso completo o la clase sola no nota el cambio, salvo que la unidad de destino
    // no esté publicada (toUnseen), porque entonces nadie ve esas clases. emptied es cómo queda la unidad de donde salen
    // si se queda sin ninguna clase que vean los alumnos. published es que sigue a la venta, porque ella y su curso están
    // publicados, y hidden que ya no se vende pero quien la compró la sigue viendo
    publishedConfirm: (
      count: number,
      from: string,
      to: string,
      {
        toUnseen = false,
        emptied = null,
      }: { toUnseen?: boolean; emptied?: 'published' | 'hidden' | null } = {},
    ) => {
      const one = count === 1;
      const head = one
        ? 'Esta clase está publicada o escondida.'
        : `${String(count)} de las clases elegidas están publicadas o escondidas.`;
      const change = toUnseen
        ? `La unidad ${to} todavía no está publicada, así que mientras siga así nadie ${one ? 'la' : 'las'} ve, ni quien compró la unidad ${from}, el curso completo o la clase sola.`
        : `Quien compró la unidad ${from} deja de ${one ? 'verla' : 'verlas'} y quien compró la unidad ${to} empieza a ${one ? 'verla' : 'verlas'}. Quien compró el curso completo o la clase sola no nota el cambio.`;
      const left =
        emptied === 'published'
          ? ` La unidad ${from} se queda sin clases que vean los alumnos, pero sigue publicada y a la venta. Si ya no la vas a usar, escóndela.`
          : emptied === 'hidden'
            ? ` La unidad ${from} se queda sin clases que vean los alumnos, y quien la compró la va a ver vacía.`
            : '';
      return {
        title: one
          ? 'Mover una clase que ya ven los alumnos'
          : 'Mover clases que ya ven los alumnos',
        body: `${head} ${change}${left}`,
        confirm: one ? 'Sí, moverla' : 'Sí, moverlas',
      };
    },
    // Una unidad de destino que no está publicada se dice en la lista, con su estado
    unitOption: (title: string, status: string) => `${title} (${status})`,
    updateNeeded:
      'Cambiar una clase de unidad estará disponible cuando se aplique la actualización del servidor.',
  },
  // Elegir varias clases de una unidad y pasarlas juntas a otra
  moveMany: {
    button: 'Mover varias clases',
    buttonFor: (unit: string) => `Mover varias clases de ${unit}`,
    group: (unit: string) => `Mover varias clases de ${unit}`,
    pick: (title: string) => `Elegir la clase ${title} para moverla`,
    count: (chosen: number) =>
      chosen === 0
        ? 'Todavía no eliges ninguna clase. Marca las que quieres mover.'
        : chosen === 1
          ? '1 clase elegida.'
          : `${String(chosen)} clases elegidas.`,
    // Las que hay están ocupadas o no se pueden mover. El motivo va abajo, en las notas del panel
    noneChoosable: 'Ahora no hay ninguna clase que puedas elegir. Abajo dice por qué.',
    all: 'Elegir todas',
    none: 'Quitar todas',
    target: 'Moverlas a la unidad',
    apply: 'Mover a esa unidad',
    toEndNote:
      'En la otra unidad quedan al final, en el mismo orden que aquí. Después las acomodas donde quieras.',
    busyNote:
      'Una clase abierta con cambios sin guardar o con un video subiendo no se puede elegir. Guarda o espera a que termine.',
    bulkNote:
      'La clase cuyo video se está subiendo desde Subir varias clases no se puede elegir hasta que termine.',
    working: 'Moviendo',
    progress: (current: number, total: number) =>
      `Moviendo ${String(current)} de ${String(total)}.`,
    // Con más de tres se dice cuántas y no cuáles, para que el aviso de arriba no tape la lista. Ya se ven en su unidad
    done: (unit: string, titles: readonly string[]) =>
      titles.length === 1
        ? `La clase ${titles[0] ?? ''} pasó a ${unit} y quedó al final.`
        : titles.length <= 3
          ? `Las clases ${listOf(titles)} pasaron a ${unit} y quedaron al final.`
          : `${String(titles.length)} clases pasaron a ${unit} y quedaron al final.`,
    /** Lo que sí se movió y, por cada motivo, las que no */
    partial: (
      unit: string,
      moved: readonly string[],
      failed: readonly { title: string; why: string }[],
    ) => {
      const head =
        moved.length === 0
          ? 'No se movió ninguna clase.'
          : moved.length === 1
            ? `La clase ${moved[0] ?? ''} pasó a ${unit} y quedó al final.`
            : moved.length <= 3
              ? `Las clases ${listOf(moved)} pasaron a ${unit} y quedaron al final.`
              : `${String(moved.length)} clases pasaron a ${unit} y quedaron al final.`;
      const byWhy = new Map<string, string[]>();
      for (const item of failed) byWhy.set(item.why, [...(byWhy.get(item.why) ?? []), item.title]);
      const fails = [...byWhy].map(([why, titles]) =>
        titles.length === 1
          ? `No se movió la clase ${titles[0] ?? ''}. ${why}`
          : `No se movieron las clases ${listOf(titles)}. ${why}`,
      );
      return [head, ...fails].join(' ');
    },
  },
  // Subir los videos de varias clases de una vez. Cada video se vuelve una clase en borrador
  bulkUpload: {
    button: 'Subir varias clases',
    buttonFor: (unit: string) => `Subir varias clases en ${unit}`,
    title: 'Subir varias clases',
    intro:
      'Elige de una vez los videos de esta unidad. Cada video se vuelve una clase en borrador con su video. Se acomodan por el número con el que empieza el nombre del archivo, y el nombre de cada clase sale del archivo. Revísalo y corrígelo antes de empezar.',
    filesLabel: 'Videos de las clases',
    choose: 'Elegir videos',
    none: 'Ningún video elegido',
    chosen: (count: number) =>
      count === 1 ? '1 video elegido' : `${String(count)} videos elegidos`,
    listLabel: (unit: string) => `Clases nuevas para ${unit}`,
    rowLabel: (place: number) => `Nombre de la clase ${String(place)}`,
    rowFile: (name: string, size: string) => `Archivo ${name}, de ${size}.`,
    titleMissing: 'Escribe el nombre de la clase.',
    // Junto al botón de empezar, que no empieza mientras falte un nombre
    missingTitleAt: (place: number) =>
      `Falta el nombre de la clase ${String(place)}. Escríbelo para poder empezar.`,
    remove: 'Quitar',
    removeFor: (name: string) => `Quitar ${name} de la lista`,
    // Para empezar de nuevo si se eligió la carpeta equivocada
    removeAll: 'Quitar todos',
    // Señales de que la lista trae algo que no va. Solo avisan, no se saltan
    looksCopy:
      'Este archivo parece una copia de otro. Si es el mismo video, quítalo para no crear dos clases iguales.',
    sameNumber: (number: number) =>
      `Otro video de la lista también empieza con el número ${String(number)}. Revisa que los dos sean de esta unidad.`,
    rejected: (problem: string) => `Este no se va a subir. ${problem}`,
    rejectedCount: (count: number) =>
      count === 1
        ? '1 video se va a saltar. El motivo está en su renglón.'
        : `${String(count)} videos se van a saltar. El motivo está en su renglón.`,
    alreadyCreated:
      'Este video ya se volvió clase desde esta lista, así que se va a saltar para no repetirla.',
    titleTaken:
      'Ya hay una clase con este nombre en la unidad, así que se va a saltar. Si es otra clase, cámbiale el nombre. Si es esa misma y le falta su video, ábrela en la unidad y súbelo ahí.',
    // Dos renglones de la misma lista con el mismo nombre. Solo avisa
    sameTitle:
      'Otro video de la lista tiene este mismo nombre de clase. Cámbiale el nombre a uno para no crear dos clases iguales.',
    // Un archivo de 0 bytes, como una descarga o una exportación que falló
    emptyFile:
      'El archivo está vacío. Puede ser una descarga o una exportación que falló. Vuelve a bajarlo o a exportarlo.',
    // Se anuncia al elegir videos, porque el foco se queda en el botón de elegir
    listReady: (count: number, skipped: number) =>
      `${count === 1 ? 'Hay 1 video en la lista.' : `Hay ${String(count)} videos en la lista.`}${
        skipped === 0
          ? ''
          : skipped === 1
            ? ' 1 se va a saltar, y el motivo está en su renglón.'
            : ` ${String(skipped)} se van a saltar, y el motivo está en su renglón.`
      }`,
    start: (count: number) =>
      count === 1
        ? 'Crear 1 clase y subir su video'
        : `Crear ${String(count)} clases y subir sus videos`,
    // Al reintentar, con alguna clase que ya está creada y solo le falta su video
    startResume: (count: number) =>
      count === 1
        ? 'Seguir con la clase que falta'
        : `Seguir con las ${String(count)} clases que faltan`,
    resumes: 'Esta clase ya está creada, así que solo se sigue subiendo su video.',
    // Al reintentar, la clase que ya estaba y ya no se puede seguir desde aquí
    resumeGone: 'Esta clase ya no está en la unidad, así que se va a saltar.',
    resumeNotKept:
      'Este navegador ya no guarda el video a medias de esta clase, así que se va a saltar. Si no terminaste de subirlo desde la clase, ábrela y súbelo desde ahí.',
    running: (current: number, total: number) =>
      `Va la clase ${String(current)} de ${String(total)}.`,
    now: (title: string, state: string) => `${title}. ${state}`,
    keepOpen:
      'Deja esta página abierta hasta que terminen todas. Si la cierras o te vas a otra sección, el video que va a medias se corta y las clases que faltan no se crean. Las que ya se crearon se quedan.',
    // Salir a media subida. Dice lo que de verdad se pierde, que no es algo escrito. Para seguir pide solo el que iba a
    // medias y los que faltan, porque uno que ya subió y al que se le cambió el nombre no se reconoce y se crearía otra vez
    leaveRunning: (remaining: number) => ({
      title: 'Se están subiendo tus clases',
      body:
        remaining === 0
          ? 'Si sales ahora, el video que va a medias se corta. Lo puedes seguir después desde su clase con el mismo archivo.'
          : remaining === 1
            ? 'Si sales ahora, el video que va a medias se corta y la clase que falta no se crea. Para seguir después, vuelve a elegir aquí solo el video que iba a medias y el que falta. El que iba a medias sigue donde iba, en su misma clase.'
            : `Si sales ahora, el video que va a medias se corta y las ${String(remaining)} clases que faltan no se crean. Para seguir después, vuelve a elegir aquí solo el video que iba a medias y los que faltan. El que iba a medias sigue donde iba, en su misma clase.`,
      stay: 'Quedarme',
      leave: 'Salir y detener la subida',
    }),
    cancel: 'Cancelar todo',
    cancelling: 'Cancelando',
    again: 'Subir otros videos',
    retry: (count: number) =>
      count === 1 ? 'Reintentar la que falta' : `Reintentar las ${String(count)} que faltan`,
    openFor: (title: string) => `Abrir la clase ${title}`,
    open: 'Abrir la clase',
    // El renglón de la clase en la unidad mientras su video sube desde aquí
    rowBusy: 'Su video se está subiendo desde Subir varias clases.',
    // El renglón de una clase que quedó sin video todavía, para que no diga que está vacía
    rowProcessing: 'Su video ya subió y se está procesando. Se pone solo en unos minutos',
    rowKept: 'Su video quedó a medias. Ábrela y elige el mismo archivo para seguir',
    rowBusyBody:
      'El video de esta clase se está subiendo desde Subir varias clases, en esta misma unidad. Cuando termine puedes abrirla y editarla.',
    states: {
      waiting: 'En espera.',
      creating: 'Creando la clase.',
      offline:
        'No hay conexión con el servidor. Se vuelve a intentar en cuanto regrese el internet.',
      uploading: (percent: number) => `Subiendo el video, ${String(percent)} por ciento.`,
      // Se cortó la conexión a media subida. El video se vuelve a intentar solo
      reconnecting: (percent: number, seconds: number) =>
        `Se cortó la conexión en ${String(percent)} por ciento. ${
          seconds > 0
            ? `Se vuelve a intentar sola en ${String(seconds)} ${seconds === 1 ? 'segundo' : 'segundos'}.`
            : 'Se vuelve a intentar sola.'
        } No cierres esta página.`,
      uploadOffline: (percent: number) =>
        `No hay internet. El video va en ${String(percent)} por ciento y se vuelve a intentar solo cuando regrese. No cierres esta página.`,
      done: 'Lista. El video se está procesando y se pone solo en la clase.',
      createFailed: (why: string) => `No se creó la clase. ${why}`,
      uploadFailed: (why: string) => `La clase quedó creada, pero sin video. ${why}`,
      cancelledCreated: 'Se canceló. La clase quedó creada, pero sin video.',
      cancelled: 'Se canceló antes de crearla.',
      skipped: 'No se creó, porque la subida se detuvo.',
      skippedCreated: 'La clase quedó creada, pero sin video, porque la subida se detuvo.',
      kept: 'Ábrela y elige el mismo archivo para seguir donde iba.',
      again: 'Ábrela para subir su video.',
      // La clase de una tanda anterior cuyo video ya no se siguió, sin tocar lo que tiene
      notResumedKept:
        'No se siguió su video, porque este navegador ya no lo guarda a medias. Si no terminaste de subirlo desde la clase, ábrela y súbelo desde ahí.',
      notResumedGone:
        'No se siguió su video, porque la clase ya no está en la unidad o ya no puedes editarla.',
    },
    summary: {
      done: (count: number) =>
        count === 1
          ? 'Se creó 1 clase con su video.'
          : `Se crearon ${String(count)} clases con su video.`,
      processing: 'Cada video tarda unos minutos en procesarse y se pone solo en su clase.',
      withoutVideo: (count: number) =>
        count === 1
          ? '1 clase quedó creada sin video. Ábrela desde su renglón para subirlo.'
          : `${String(count)} clases quedaron creadas sin video. Ábrelas desde su renglón para subirlo.`,
      notCreated: (count: number) =>
        count === 1 ? '1 clase no se creó.' : `${String(count)} clases no se crearon.`,
      notResumed: (count: number) =>
        count === 1
          ? 'El video de 1 clase que ya estaba creada no se siguió. El motivo está en su renglón.'
          : `El video de ${String(count)} clases que ya estaban creadas no se siguió. El motivo está en su renglón.`,
      cancelled: 'Se canceló la subida. Las clases que faltaban no se crearon.',
      stopped: (why: string) =>
        `Se detuvo la subida. ${why} Las clases que faltaban no se crearon.`,
    },
  },
  subjects: {
    loadingLabel: 'Cargando los cursos',
    empty: 'Todavía no tienes cursos. Escribe el nombre del primero y créalo.',
    listLabel: 'Cursos',
    counts: (units: number, lessons: number) =>
      `${units} ${units === 1 ? 'unidad' : 'unidades'} y ${lessons} ${lessons === 1 ? 'clase' : 'clases'}`,
    /** Uno sin nada adentro, en lugar de una cuenta en ceros */
    noneYet: 'Todavía sin clases',
    unitsOnly: (units: number) => `${units} ${units === 1 ? 'unidad' : 'unidades'}`,
    createTitle: 'Nombre del curso nuevo',
    createHint: 'Nace como borrador. Cuando tenga contenido, lo envías a aprobación.',
    createButton: 'Crear curso',
    newButton: 'Crear otro curso',
    creating: 'Creando',
    createCancel: 'Cancelar',
    // Los filtros y la búsqueda
    filterLabel: 'Filtrar por estado',
    filters: {
      all: 'Todos',
      published: 'Publicados',
      draft: 'Borradores',
      pending: 'En espera',
      hidden: 'Escondidos',
    },
    searchLabel: 'Buscar un curso',
    noResults: 'Ningún curso coincide con lo que buscas.',
    clear: 'Ver todos los cursos',
    found: (n: number) => (n === 1 ? '1 curso' : `${String(n)} cursos`),
    // La tarjeta de cada curso
    countsWithAccess: (counts: string, n: number, more: boolean) =>
      `${counts}, ${n.toLocaleString('es-MX')} ${n === 1 ? 'acceso' : 'accesos'}${more ? ' o más' : ''}`,
    publishedLessons: (n: number) =>
      n === 1 ? '1 clase publicada' : `${String(n)} clases publicadas`,
    unpublishedLessons: (n: number) => `${String(n)} sin publicar`,
    loadingDetails: 'Revisando sus clases',
    noLessons: 'Todavía no tiene clases',
    noMaterial: (n: number) => `${String(n)} ${n === 1 ? 'clase' : 'clases'} sin video ni archivos`,
    waiting: (n: number) =>
      n === 1 ? '1 clase espera aprobación' : `${String(n)} clases esperan aprobación`,
    noPrice: 'Sin precio, así que todavía no se vende. Lo pone el administrador',
    unread: 'No pudimos revisar sus clases',
    complete: 'Todas sus clases tienen material',
    addMaterial: 'Subir lo que falta',
    addMaterialFor: (title: string) => `Subir lo que falta en ${title}`,
    addLessons: 'Agregar clases',
    addLessonsFor: (title: string) => `Agregar clases en ${title}`,
    menuFor: (title: string) => `Más opciones de ${title}`,
    publishAgain: 'Volver a publicar',
    publishTitle: (title: string) => `Volver a publicar ${title}`,
    publishBody: 'El curso regresa a la tienda y se puede comprar otra vez.',
    publishConfirm: 'Sí, publicar',
    withdrawTitle: (title: string) => `Cancelar la solicitud de eliminar ${title}`,
    withdrawBody: 'El curso sigue como está y el administrador ya no recibe tu solicitud.',
    withdrawKeep: 'Dejar la solicitud',
    working: 'Guardando',
  },
  subject: {
    loadingLabel: 'Cargando el curso',
    loadingTitle: 'Contenido del curso',
    back: 'Volver a mis cursos',
    backToAdmin: 'Volver a Cursos y precios',
    /** Cuando se llegó desde la cola */
    backToApprovals: 'Volver a Por aprobar',
    noun: 'el curso',
    dataTitle: 'Nombre y descripción del curso',
    dataHint: 'Lo que lee el alumno antes de comprar',
    titleLabel: 'Nombre del curso',
    structureTitle: 'Unidades y clases',
    structureEmpty: 'Este curso todavía no tiene unidades. Agrega la primera.',
    blockNoun: 'la unidad',
    blockTitle: 'Nombre de la unidad',
    blockDescription: 'Descripción de la unidad',
    blockDescriptionHint: 'Opcional. Lo que el alumno lee de la unidad antes de comprar.',
    newBlockTitle: 'Nombre de la unidad nueva',
    newBlockDescription: 'Descripción de la unidad nueva',
    newBlockButton: 'Agregar unidad',
    blockAdded: 'La unidad quedó agregada.',
    blockEdit: (title: string) => `Editar la unidad ${title}`,
    lessonsLabel: (title: string) => `Clases de ${title}`,
    lessonsEmpty: 'Esta unidad todavía no tiene clases.',
    // Una unidad publicada se vende aunque los alumnos no vean ninguna de sus clases
    unitOnSaleEmpty:
      'Esta unidad está publicada y a la venta, pero no tiene ninguna clase publicada. Publícale clases o escóndela para que deje de venderse.',
    newLessonTitle: 'Nombre de la clase nueva',
    newLessonLabel: (title: string) => `Nombre de la clase nueva en ${title}`,
    newLessonButton: 'Agregar clase',
    newLessonFor: (title: string) => `Agregar clase en ${title}`,
    lessonAdded: 'La clase quedó agregada. Ábrela para subir su video.',
    lessonMeta: (assets: number, quizzes: number) =>
      assets + quizzes === 0
        ? 'Vacía, ábrela para subir su video'
        : `${assets} ${assets === 1 ? 'archivo o video' : 'archivos o videos'}, ${quizzes} ${quizzes === 1 ? 'cuestionario' : 'cuestionarios'}`,
    quizzesTitle: 'Cuestionarios de todo el curso',
    quizzesHint: 'Para un examen final o de práctica',
    blockQuizzes: 'Cuestionarios de la unidad',
    blockQuizzesFor: (title: string) => `Cuestionarios de la unidad ${title}`,
    blockMenuFor: (title: string) => `Más acciones de la unidad ${title}`,
  },
} as const;
