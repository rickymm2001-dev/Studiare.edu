// Textos de Mis cursos del instructor. La lista, la página de un curso, mover y subir varias clases.
// panels.ts los compone, así que se leen igual que antes desde t.lanes.panels.instructor
import { listOf } from './listOf';

export const instructorCoursesText = {
  // El aviso de lo que se acaba de enviar, publicar, esconder o retirar. Dice si fue el curso, una unidad o una clase, y
  // concuerda con eso. El de un cuestionario va con los suyos, en instructorLessonQuiz.ts
  statusSaid: {
    subject: {
      pending:
        'El curso quedó pendiente de aprobación. Se publica cuando el administrador lo apruebe.',
      published: 'Quedó publicado el curso.',
      hidden: 'Quedó escondido el curso. Quien ya lo compró lo sigue viendo.',
      withdrawn:
        'El curso quedó otra vez como borrador, junto con lo que tenía dentro en espera de aprobación. Lo puedes cambiar y volver a enviarlo cuando quieras.',
    },
    block: {
      pending:
        'La unidad quedó pendiente de aprobación. Se publica cuando el administrador la apruebe.',
      published: 'Quedó publicada la unidad.',
      hidden: 'Quedó escondida la unidad. Quien ya la compró la sigue viendo.',
      withdrawn:
        'La unidad quedó otra vez como borrador, junto con lo que tenía dentro en espera de aprobación. La puedes cambiar y volver a enviarla cuando quieras.',
    },
    lesson: {
      pending:
        'La clase quedó pendiente de aprobación. Se publica cuando el administrador la apruebe.',
      published: 'Quedó publicada la clase.',
      hidden: 'Quedó escondida la clase. Quien ya la compró la sigue viendo.',
      withdrawn:
        'La clase quedó otra vez como borrador. La puedes cambiar y volver a enviarla cuando quieras.',
    },
  },
  // Enviar o publicar una sola cosa. Cada botón dice si es el curso, una unidad o una clase
  sendOne: {
    // short es para el teléfono y para confirmar, donde el título ya dice lo demás
    subject: {
      send: 'Enviar el curso a aprobación',
      short: 'Enviar el curso',
      publish: 'Publicar el curso',
    },
    block: {
      send: 'Enviar la unidad a aprobación',
      short: 'Enviar la unidad',
      publish: 'Publicar la unidad',
    },
    lesson: {
      send: 'Enviar la clase a aprobación',
      short: 'Enviar la clase',
      publish: 'Publicar la clase',
    },
    /** Desde arriba del curso, cuando una unidad o una clase es lo único que queda en borrador */
    onlyOne: (what: string) =>
      `Se va a enviar al administrador ${what}, lo único que sigue en borrador en este curso.`,
    /** En el menú del curso, cuando el botón de arriba envía todo */
    subjectOnly: 'Enviar solo el curso a aprobación',
    /** El nombre del botón para el lector de pantalla. Empieza con lo que se ve */
    named: (action: string, title: string) => `${action}, ${title}`,
    // Lo que no va incluido, debajo de la opción del menú
    subjectLeaves: 'No incluye las unidades ni las clases que siguen en borrador.',
    blockLeaves: (drafts: number) =>
      drafts === 1
        ? 'No incluye su clase en borrador.'
        : `No incluye sus ${String(drafts)} clases en borrador.`,
  },
  // Antes de enviar o publicar una clase sin video listo ni archivos. Avisa y deja seguir. El servidor solo la recibe así
  // cuando tiene un cuestionario publicado con preguntas
  bareLesson: {
    title: (sends: boolean) =>
      sends
        ? 'Enviar esta clase sin video ni archivos'
        : 'Publicar esta clase sin video ni archivos',
    missing: (title: string) => `${title} todavía no tiene un video listo ni archivos.`,
    /** Su video se está subiendo o procesando */
    onWay: (title: string) =>
      `El video de ${title} todavía no está listo, y la clase no tiene archivos. Si lo esperas, se pone solo al terminar.`,
    rule: (sends: boolean) =>
      sends
        ? 'Con un cuestionario publicado se envía así. Sin él no se puede enviar y se queda en borrador.'
        : 'Con un cuestionario publicado se publica así. Sin él no se puede publicar y se queda como está.',
    confirm: (sends: boolean) => (sends ? 'Enviar de todos modos' : 'Publicar de todos modos'),
  },
  /** En la pregunta de esconder una clase que tiene video */
  hideLessonInstead:
    'Si lo que salió mal es el video, no hace falta esconderla. Lo cambias en Video y archivos de la clase, y los alumnos que ya la tienen ven el nuevo.',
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
    // Las que van sin video listo ni archivos. Con más de tres se dice cuántas y no cuáles
    bare: (titles: readonly string[]) =>
      titles.length === 1
        ? `La clase ${titles[0] ?? ''} todavía no tiene un video listo ni archivos. Solo se envía si tiene un cuestionario publicado.`
        : `${
            titles.length <= 3 ? `Las clases ${listOf(titles)}` : `${String(titles.length)} clases`
          } todavía no tienen un video listo ni archivos. Solo se envían las que tienen un cuestionario publicado.`,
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
    title: (title: string) => `Mover ${title}`,
    close: 'Cerrar',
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
    /** Lo mismo, cuando las elegidas salen de dos o más unidades. emptied son las que se quedan vacías para los alumnos */
    publishedConfirmMany: (
      count: number,
      from: readonly string[],
      to: string,
      {
        toUnseen = false,
        emptied = [],
      }: { toUnseen?: boolean; emptied?: readonly { title: string; onSale: boolean }[] } = {},
    ) => {
      const head = `${String(count)} de las clases elegidas están publicadas o escondidas.`;
      const change = toUnseen
        ? `La unidad ${to} todavía no está publicada, así que mientras siga así nadie las ve, ni quien compró las unidades ${listOf(from)}, el curso completo o las clases solas.`
        : `Quien compró las unidades ${listOf(from)} deja de ver las que salen de ahí y quien compró la unidad ${to} empieza a verlas. Quien compró el curso completo o las clases solas no nota el cambio.`;
      const left = emptied.map(({ title, onSale }) =>
        onSale
          ? ` La unidad ${title} se queda sin clases que vean los alumnos, pero sigue publicada y a la venta. Si ya no la vas a usar, escóndela.`
          : ` La unidad ${title} se queda sin clases que vean los alumnos, y quien la compró la va a ver vacía.`,
      );
      return {
        title: 'Mover clases que ya ven los alumnos',
        body: `${head} ${change}${left.join('')}`,
        confirm: 'Sí, moverlas',
      };
    },
    // Una unidad de destino que no está publicada se dice en la lista, con su estado
    unitOption: (title: string, status: string) => `${title} (${status})`,
    updateNeeded:
      'Cambiar una clase de unidad estará disponible cuando se aplique la actualización del servidor.',
  },
  // Elegir varias clases del curso y pasarlas juntas a otra unidad
  moveMany: {
    button: 'Mover varias clases',
    /** La casilla de la unidad, que elige o quita todas las suyas */
    allOf: (unit: string) => `Elegir todas las clases de ${unit}`,
    pick: (title: string) => `Elegir la clase ${title} para moverla`,
    count: (chosen: number) =>
      chosen === 0
        ? 'Marca las clases que quieres mover.'
        : chosen === 1
          ? '1 clase elegida.'
          : `${String(chosen)} clases elegidas.`,
    // Las que hay están ocupadas o no se pueden mover. El motivo va abajo, en las notas del panel
    noneChoosable: 'Ahora no hay ninguna clase que puedas elegir. Abajo dice por qué.',
    target: 'Unidad a la que se mueven',
    targetEmpty: 'Elige la unidad',
    apply: 'Mover',
    finish: 'Listo',
    toEndNote:
      'En la otra unidad quedan al final, en el mismo orden que aquí. Después las acomodas donde quieras.',
    /** Lo elegido ya está en la unidad de destino */
    alreadyThere: 'Las clases que elegiste ya están en esa unidad.',
    busyNote:
      'Una clase abierta con cambios sin guardar o con un video subiendo no se puede elegir. Guarda o espera a que termine.',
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
    path: (subjectId: string, unitId: string) =>
      `/instructor/materias/${subjectId}/unidades/${unitId}/subir`,
    title: 'Subir varias clases',
    loading: 'Cargando la unidad',
    where: (course: string, unit: string) => `${course}, unidad ${unit}`,
    backTo: (course: string) => `Volver a ${course}`,
    /** Mientras el curso carga y no se sabe su nombre */
    backToCourse: 'Volver al curso',
    unitGone: 'Esta unidad ya no está en el curso. Puede que se haya borrado.',
    intro:
      'Cada video se vuelve una clase en borrador. Se acomodan por el número con el que empieza su archivo. Revisa los nombres antes de empezar.',
    filesLabel: 'Videos de las clases',
    drop: 'Arrastra aquí los videos de esta unidad',
    dropMore: 'Arrastra aquí más videos',
    // Con el dedo no se arrastra nada
    dropTouch: 'Elige los videos de esta unidad',
    dropMoreTouch: 'Elige más videos',
    dropHint: 'Cada video se vuelve una clase en borrador. Antes de empezar revisas los nombres.',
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
    keepOpen:
      'Quédate en esta pantalla hasta que terminen todas. Aquí las clases se crean una por una, así que si sales o cierras la página, el video que va a medias se corta y las clases que faltan no se crean. Las que ya se crearon se quedan.',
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
    cancelAsk: {
      title: 'Cancelar todo',
      body: 'El video que va a medias se corta y las clases que faltan no se crean. Las que ya se crearon se quedan.',
      confirm: 'Cancelar todo',
      keep: 'Seguir subiendo',
    },
    percent: (value: number) => `${String(value)} %`,
    // La insignia de cada renglón mientras sube y al terminar. Lo demás lo dice su texto
    badges: {
      waiting: 'En espera',
      creating: 'Creando',
      paused: 'Sin conexión',
      uploading: 'Subiendo',
      done: 'Procesando',
      failed: 'No se subió',
      notCreated: 'No se creó',
      cancelled: 'Cancelada',
      skipped: 'Se saltó',
    },
    again: 'Subir otros videos',
    retry: (count: number) =>
      count === 1 ? 'Reintentar la que falta' : `Reintentar las ${String(count)} que faltan`,
    openFor: (title: string) => `Abrir la clase ${title}`,
    open: 'Abrir la clase',
    // El renglón de una clase que todavía no tiene video, para que no diga que está vacía
    rowKept: 'Su video quedó a medias. Ábrela y elige el mismo archivo para seguir',
    // Las clases de la unidad, a un lado mientras se suben las nuevas
    index: {
      count: (lessons: number) => `${String(lessons)} ${lessons === 1 ? 'clase' : 'clases'}`,
      empty: 'Todavía no tiene clases.',
      uploading: 'Subiendo',
      processing: 'Procesando',
      isNew: 'Nueva',
      resume:
        'Si la subida se corta, puedes seguirla después desde este mismo navegador con el mismo archivo.',
    },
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
      done: 'Subida, procesando el video. Se pone solo en la clase.',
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
    tabsLabel: 'Partes del curso',
    tabs: {
      content: 'Contenido',
      data: 'Datos del curso',
      quizzes: 'Cuestionarios del curso',
      /** Lo que no cabe en el teléfono. El lector de pantalla lo sigue diciendo */
      phoneOmits: ' del curso',
    },
    viewAsStudent: 'Ver como alumno',
    titleLabel: 'Nombre del curso',
    // Ordenar y mover varias. Cambian la barra de arriba mientras duran
    organize: 'Organizar',
    sort: 'Ordenar',
    sortHint: 'Acomoda con las flechas o arrastra desde la orilla',
    sortHintPhone: 'Acomoda con las flechas',
    sortDone: 'Listo',
    handleFor: (title: string) => `Mover ${title} con las flechas del teclado`,
    placed: (title: string, place: number, count: number) =>
      `${title} quedó en el lugar ${String(place)} de ${String(count)}.`,
    // Cómo va el curso, a un lado
    progress: {
      title: 'Cómo va el curso',
      lessons: (total: number) => `${String(total)} ${total === 1 ? 'clase' : 'clases'}`,
      counts: {
        published: 'Publicadas',
        pending: 'Pendientes de aprobación',
        draft: 'En borrador',
        hidden: 'Escondidas',
      },
      /** Con su número a un lado. Son de las de arriba, no otras */
      missing: 'De estas, falta video en',
      empty: 'Cuando agregues clases, aquí ves cuáles faltan.',
      unfinished: 'Por terminar',
      why: {
        pending: 'La revisa el administrador',
        draft: 'En borrador, falta enviarla',
        /** Para el administrador, que publica sin esperar a nadie */
        draftAdmin: 'En borrador, falta publicarla',
        pendingAdmin: 'Espera tu aprobación',
        missing: 'Le falta su video',
        uploading: 'Se está subiendo su video',
      },
      more: (rest: number) =>
        rest === 1 ? 'Ver 1 clase más por terminar' : `Ver ${String(rest)} clases más por terminar`,
      less: 'Ver menos',
      emptySend: 'Para enviar el curso a aprobación necesita al menos una clase.',
      allPublished: 'Todas las clases están publicadas.',
      /** Hay alguna escondida, así que no se dice que todas estén publicadas */
      nothingLeft: 'No queda ninguna clase por terminar.',
      students: (total: number, more: boolean) =>
        `${total.toLocaleString('es-MX')}${more ? ' o más' : ''} ${total === 1 && !more ? 'alumno' : 'alumnos'} con acceso`,
    },
    // La pestaña Datos del curso
    data: {
      title: 'Nombre y descripción',
      hint: 'Lo que lee el alumno antes de comprar.',
      price: 'El precio lo pone el administrador.',
      discard: 'Descartar',
      save: 'Guardar cambios',
      preview: 'Así lo ve el alumno',
      noDescription: 'Todavía sin descripción.',
    },
    structureTitle: 'Unidades y clases',
    structureEmpty: 'Este curso todavía no tiene unidades. Agrega la primera.',
    blockTitle: 'Nombre de la unidad',
    blockDescription: 'Descripción de la unidad',
    blockDescriptionHint: 'Opcional. Lo que el alumno lee de la unidad antes de comprar.',
    newBlockTitle: 'Nombre de la unidad nueva',
    newBlockDescription: 'Descripción de la unidad nueva',
    newBlockButton: 'Agregar unidad',
    newBlockForm: 'Unidad nueva',
    closeNote: 'Cerrar el aviso',
    blockAdded: 'La unidad quedó agregada.',
    blockEdit: (title: string) => `Editar la unidad ${title}`,
    unitsLabel: 'Unidades del curso',
    lessonsLabel: (title: string) => `Clases de ${title}`,
    lessonsEmpty: 'Esta unidad todavía no tiene clases.',
    /** Junto al nombre de la unidad. Con todas publicadas basta un número */
    unitLessons: (lessons: number, published: number) =>
      lessons === 0
        ? 'Sin clases'
        : lessons === published
          ? lessons === 1
            ? '1 clase publicada'
            : `${String(lessons)} clases publicadas`
          : `${String(lessons)} ${lessons === 1 ? 'clase' : 'clases'}, ${
              published === 0
                ? 'ninguna publicada'
                : published === 1
                  ? '1 publicada'
                  : `${String(published)} publicadas`
            }`,
    blockMove: 'Mover',
    blockDelete: 'Borrar la unidad',
    lessonMenuFor: (title: string) => `Más acciones de la clase ${title}`,
    lessonMove: 'Mover',
    lessonDelete: 'Borrar la clase',
    minutes: (total: number) => `${String(total)} min`,
    withFiles: 'Con archivos',
    withQuiz: 'Con cuestionario',
    missingVideo: 'Falta video',
    /** Ya subió. Se está procesando o espera que se confirme su duración */
    videoPending: 'Su video ya subió y todavía no está listo. Ábrela para ver en qué va',
    /** Sube ahora mismo desde su editor, en esta página */
    videoUploading: 'Se está subiendo un video. Ábrela para ver en qué va',
    // Una unidad publicada se vende aunque los alumnos no vean ninguna de sus clases
    unitOnSaleEmpty:
      'Esta unidad está publicada y a la venta, pero no tiene ninguna clase publicada. Publícale clases o escóndela para que deje de venderse.',
    newLessonTitle: 'Nombre de la clase nueva',
    newLessonLabel: (title: string) => `Nombre de la clase nueva en ${title}`,
    newLessonButton: 'Agregar clase',
    newLessonFor: (title: string) => `Agregar clase en ${title}`,
    lessonAdded: 'La clase quedó agregada. Ábrela para subir su video.',
    /**
     * Lo que lleva la clase, para el lector de pantalla y para cuando el servidor no dice qué es cada archivo. Solo cuenta lo
     * que ya está listo, así que una con su video en camino también sale en ceros y no se dice que esté vacía
     */
    lessonMeta: (assets: number, quizzes: number) =>
      assets + quizzes === 0
        ? 'Sin video listo ni archivos, ábrela para ver qué le falta'
        : `${assets} ${assets === 1 ? 'archivo o video' : 'archivos o videos'}, ${quizzes} ${quizzes === 1 ? 'cuestionario' : 'cuestionarios'}`,
    quizzesTitle: 'Cuestionarios de todo el curso',
    quizzesHint: 'Para un examen final o de práctica.',
    blockQuizzes: 'Cuestionarios de la unidad',
    blockQuizzesFor: (title: string) => `Cuestionarios de la unidad ${title}`,
    blockMenuFor: (title: string) => `Más acciones de la unidad ${title}`,
    closeQuizzes: 'Cerrar los cuestionarios',
  },
} as const;
