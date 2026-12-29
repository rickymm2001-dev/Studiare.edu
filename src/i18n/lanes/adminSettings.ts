// Textos de los dos paneles con los que el administrador opera sin SQL, Funciones y reglas y Bitácora, y del libro de
// comisiones dentro de Promotores y comisiones. Viven aparte de panels.ts para no chocar con las otras pantallas del panel
const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export const adminSettingsText = {
  // En Configuración, para que quien busque las funciones sepa dónde quedaron
  drawerPointer:
    'Las funciones y las reglas de la plataforma se cambian en Funciones y reglas. Lo que cada quien cambió queda en Bitácora.',
  panels: {
    settings: {
      title: 'Funciones y reglas',
      hint: 'Prende o apaga funciones y cambia las reglas de la plataforma',
    },
    log: {
      title: 'Bitácora',
      hint: 'Quién cambió qué y cuándo',
    },
  },
  sections: {
    label: 'Qué quieres cambiar',
    flags: 'Funciones',
    rules: 'Reglas',
  },
  /** El servidor todavía no tiene las funciones de la migración. Todo queda en lectura */
  readOnly:
    'Aquí puedes ver cómo está todo, pero todavía no se puede guardar. Falta una actualización del servidor, que aplica Ricardo. En cuanto esté, esta pantalla guarda sin hacer nada más.',
  flags: {
    intro:
      'Cada función se prende o se apaga para todos los alumnos. Lo ven la próxima vez que abran o recarguen la app. Cada cambio queda en la bitácora.',
    on: 'Prendida',
    off: 'Apagada',
    /** El servidor no tiene un valor guardado y vale el de la app */
    factory: 'Valor de fábrica',
    /** Una que el servidor lee por su cuenta y no tiene guardada. Para él está apagada, diga lo que diga la app */
    serverUnsaved: 'Sin guardar. El servidor la toma como apagada',
    turnOn: 'Prender',
    turnOff: 'Apagar',
    turnOnFor: (name: string) => `Prender ${name}`,
    turnOffFor: (name: string) => `Apagar ${name}`,
    confirmOnTitle: (name: string) => `¿Prender ${name}?`,
    confirmOffTitle: (name: string) => `¿Apagar ${name}?`,
    confirmOn: 'Queda prendida para todos los alumnos en cuanto abran o recarguen la app.',
    confirmOff: 'Queda apagada para todos los alumnos en cuanto abran o recarguen la app.',
    turnedOn: (name: string) => `Listo. ${name} quedó prendida.`,
    turnedOff: (name: string) => `Listo. ${name} quedó apagada.`,
    /** Va después de turnedOn o turnedOff. Lo ya abierto en esta pestaña sigue como estaba hasta recargar */
    reloadHint: 'Recarga la página para verlo en tu propia sesión.',
    hiddenNote:
      'No salen aquí el segundo factor obligatorio, que solo cambia el dueño, ni las funciones de la edición que está en pausa.',
    groups: {
      access: 'Entrar a la app',
      store: 'Tienda y cobros',
      study: 'Clases y estudio',
      community: 'Instructores y comunidad',
      invites: 'Invitaciones',
      service: 'Avisos y medición',
    },
    /** El nombre y lo que hace cada función. warning sale en la confirmación de las que tocan cobros, correos o la tienda */
    items: {
      googleSignIn: {
        name: 'Continuar con Google',
        what: 'Muestra el botón de Google en Entrar y en Crear cuenta. Préndela solo con el proveedor de Google ya configurado en Supabase, porque sin eso el botón lleva a una página de error.',
      },
      appleSignIn: {
        name: 'Continuar con Apple',
        what: 'Muestra el botón de Apple en Entrar y en Crear cuenta. Préndela solo con el proveedor de Apple ya configurado en Supabase, porque sin eso el botón lleva a una página de error.',
      },
      guidedTour: {
        name: 'Recorrido guiado',
        what: 'El recorrido de bienvenida la primera vez que alguien entra y el botón para verlo otra vez en Configuración.',
      },
      courseArea: {
        name: 'Tienda y Mis cursos',
        what: 'La tienda y Mis cursos en el menú del alumno.',
        warning: 'Apagada, los alumnos dejan de ver la tienda y sus cursos en el menú.',
      },
      coursePlans: {
        name: 'Planes Pro, Max y Ultra',
        what: 'Los planes por suscripción en la tienda. El servidor también la revisa antes de abrir una suscripción.',
        warning:
          'Abre o cierra la venta de planes por suscripción. Revisa antes que los precios de los planes estén puestos.',
      },
      courseCart: {
        name: 'Carrito y cupones',
        what: 'El carrito con varios cursos, los cupones de descuento y el panel de Cupones. Apagada, cada curso se compra por separado.',
        warning:
          'Cambia la forma en que los alumnos pagan. Con ella apagada los cupones dejan de poder usarse.',
      },
      courseMercadoPago: {
        name: 'Cobro con Mercado Pago',
        what: 'La compra de cursos pasa por Mercado Pago, donde el alumno elige tarjeta, OXXO, SPEI o saldo. Apagada, el cobro sigue con Stripe.',
        warning:
          'Cambia la pasarela con la que se cobra. Préndela solo con la cuenta de Mercado Pago y sus avisos ya probados.',
      },
      courseWallets: {
        name: 'Apple Pay y Google Pay',
        what: 'Ofrece los botones de Apple Pay y Google Pay, que cobra Stripe, en los aparatos que los tienen.',
        warning:
          'Cambia las formas de pago que ve el alumno. Préndela solo con las billeteras activas en Stripe.',
      },
      courseDeletion: {
        name: 'Eliminar cursos',
        what: 'Los botones para eliminar un curso y recuperarlo. Con ella apagada, lo que ya se eliminó se queda igual.',
        warning: 'Permite quitar cursos de la venta. Revisa antes quién tiene acceso al panel.',
      },
      lessonTranscript: {
        name: 'Transcripción de la clase',
        what: 'La pestaña Transcripción en cada clase y su apartado en el editor del instructor.',
      },
      partialExam: {
        name: 'Simulador de parcial',
        what: 'El simulador cronometrado con las preguntas del instructor, en Estudio y en Mis cursos.',
      },
      fileCards: {
        name: 'Tarjetas desde tus archivos',
        what: 'La pestaña de Estudio donde el alumno hace tarjetas a partir de sus PDF, documentos o presentaciones.',
      },
      studentDates: {
        name: 'Fechas importantes del alumno',
        what: 'El alumno anota sus exámenes en el Calendario y su instructor ve en su panel los que haga visibles.',
        warning:
          'Prendida, el instructor ve en esas fechas el nombre completo de los alumnos que lo aceptaron, y el alias de los demás. Quien no ha aceptado el aviso de privacidad vigente sale también con su alias. Apagada, el servidor tampoco guarda ni muestra fechas. Préndela solo con el aviso de privacidad nuevo ya publicado.',
      },
      deckCatalogCloud: {
        name: 'Catálogo de mazos en la nube',
        what: 'Los mazos precargados se bajan del servidor, por partes y según el plan. Apagada, se usan los que vienen con la app.',
      },
      instructorProfiles: {
        name: 'Perfil público del instructor',
        what: 'La página de cada instructor, la pestaña Instructor en la ficha del curso y su edición y revisión en los paneles.',
      },
      landingInstructors: {
        name: 'Instructores en la portada',
        what: 'La sección Instructores de la portada. Quien llega por primera vez puede no verla hasta su siguiente visita.',
      },
      courseReviews: {
        name: 'Reseñas de los cursos',
        what: 'Las reseñas en la ficha de cada curso y el panel de Reseñas. Solo reseña quien tiene acceso vigente.',
      },
      courseBooking: {
        name: 'Agendar asesoría',
        what: 'El botón Agendar asesoría en Mis cursos, cuando el instructor ya puso su página de citas.',
      },
      courseSupport: {
        name: 'Seguimiento por WhatsApp y Meet',
        what: 'El WhatsApp de dudas, la sesión semanal y los grupos de estudio de cada curso, para quien lo compró.',
      },
      alumniReviews: {
        name: 'Encuesta y reseñas de exalumnos',
        what: 'La encuesta para exalumnos, su panel y su sección en la ficha de cada curso.',
      },
      courseWaitlist: {
        name: 'Registro a cursos próximos',
        what: 'Las tarjetas de los cursos que vienen y el registro anticipado. El servidor no acepta registros con ella apagada.',
      },
      blog: {
        name: 'Blog',
        what: 'El blog público en el menú y su editor en Administración.',
      },
      inviteArea: {
        name: 'Invitar con enlace personal',
        what: 'La pantalla Invitar en el menú del alumno, con su enlace personal.',
      },
      referralRewards: {
        name: 'Créditos por invitar',
        what: 'El aviso de Invita y gana en la portada. La misma función abre el saldo de créditos y su uso al pagar.',
        warning: 'Abre o cierra los créditos por invitar, que se descuentan al pagar.',
      },
      emailReminders: {
        name: 'Recordatorios por correo',
        what: 'La sección Recordatorios por correo en los ajustes del repaso. Los correos solo salen si el envío está prendido en Configuración.',
        warning:
          'Con el envío de correos prendido, los alumnos que lo pidan empiezan a recibir recordatorios.',
      },
      productAnalytics: {
        name: 'Medición de uso',
        what: 'Mide cómo se usa la app, solo de quien dio su permiso.',
      },
      errorMonitoring: {
        name: 'Reporte de errores a Sentry',
        what: 'Manda a Sentry los errores del navegador, solo de quien dio su permiso. Los errores de Sitio y registros no dependen de esta función.',
      },
    },
  },
  rules: {
    intro:
      'Cada regla acepta solo valores dentro de su rango, y el servidor los revisa otra vez al guardar. Cada cambio queda en la bitácora.',
    save: 'Guardar',
    discard: 'Descartar cambios',
    confirmTitle: (title: string) => `¿Guardar ${title}?`,
    confirmBody: 'Aplica de inmediato para todos. Esto es lo que cambia.',
    confirm: 'Sí, guardar',
    saved: (title: string) => `Listo. Se guardó ${title}.`,
    change: (label: string, from: string, to: string) => `${label}, de ${from} a ${to}`,
    yes: 'Sí',
    no: 'No',
    notSet: 'sin valor',
    range: (min: number, max: number) => `De ${String(min)} a ${String(max)}.`,
    errors: {
      empty: 'Escribe un número.',
      whole: 'Va un número entero, sin decimales.',
      range: (min: number, max: number) => `Va de ${String(min)} a ${String(max)}.`,
      pair: 'El tope total no puede ser menor que el tope por persona.',
    },
    /** Sin su fila en la base la devolución no se puede guardar desde aquí */
    refundsMissing:
      'La política de devoluciones todavía no está puesta en el servidor, así que aquí no se puede cambiar. Se pone con Ricardo.',
    refundsLegal:
      'El plazo y el porcentaje también están escritos en los Términos y en los textos de la compra. Si los cambias aquí, pide que se actualicen esos textos para que digan lo mismo.',
    items: {
      device_policy: {
        title: 'Dispositivos y sesiones',
        hint: 'Un solo dispositivo activo por cuenta y los avisos por uso raro',
        fields: {
          requireCode: {
            label: 'Pedir código en un dispositivo nuevo',
            hint: 'Quien entra desde un dispositivo que su cuenta no conoce confirma con un código que llega a su correo.',
          },
          blockSwitching: {
            label: 'Bloquear al pasar el tope de cambios',
            hint: 'Apagada, al llegar al tope de cambios solo te llega un aviso. Prendida, además la cuenta ya no puede cambiar de dispositivo hasta que pase la ventana.',
          },
          releaseAlertAfter: {
            label: 'Cambios de dispositivo para avisarte',
            hint: 'Cuántas veces cambia una cuenta de dispositivo, dentro de la ventana, para que te llegue un aviso de cuenta compartida.',
          },
          windowHours: {
            label: 'Ventana en horas',
            hint: 'El periodo en el que se cuentan los cambios, las sesiones y los dispositivos.',
          },
          sessionChurnAfter: {
            label: 'Sesiones nuevas para avisarte',
            hint: 'Cuántas veces recupera la sesión un mismo dispositivo, dentro de la ventana, para que te llegue un aviso. Pasa cuando dos personas se la quitan una a otra.',
          },
          manyDevicesAfter: {
            label: 'Dispositivos distintos para avisarte',
            hint: 'Cuántos dispositivos distintos registra una cuenta, dentro de la ventana, para que te llegue un aviso.',
          },
        },
      },
      playback_binge_policy: {
        title: 'Aviso por ver demasiadas clases',
        hint: 'Te avisa cuando una cuenta pide el video de casi todo un curso en poco tiempo',
        fields: {
          enabled: {
            label: 'Avisar por consumo raro',
            hint: 'Apagada, no se genera ningún aviso de este tipo.',
          },
          windowHours: {
            label: 'Ventana en horas',
            hint: 'El periodo en el que se cuentan las clases pedidas.',
          },
          minCourseLessons: {
            label: 'Clases mínimas del curso',
            hint: 'Los cursos con menos clases con video no generan aviso por porcentaje.',
          },
          ratioPercent: {
            label: 'Porcentaje del curso',
            hint: 'Avisa cuando alguien pide el video de este porcentaje de las clases de un curso, o más.',
          },
          absoluteLessons: {
            label: 'Clases en total',
            hint: 'Avisa cuando alguien pide el video de este número de clases, o más, sin importar el curso.',
          },
          cooldownDays: {
            label: 'Días sin repetir el aviso',
            hint: 'Después de atender un aviso, no llega otro de la misma cuenta y el mismo curso en estos días.',
          },
        },
      },
      course_refunds: {
        title: 'Devoluciones',
        hint: 'El plazo y lo que se puede haber visto para pedir una devolución',
        fields: {
          windowDays: {
            label: 'Días para pedir la devolución',
            hint: 'Contados desde el pago.',
          },
          maxWatchedPercent: {
            label: 'Porcentaje visto como máximo',
            hint: 'Quien vio más de este porcentaje de lo que compró ya no cumple la política.',
          },
          refundingStaleDays: {
            label: 'Días para marcar una devolución atorada',
            hint: 'Una devolución que lleva estos días en proceso sale marcada en Ventas para que la revises.',
          },
        },
      },
      waitlist_limits: {
        title: 'Topes del registro a cursos próximos',
        hint: 'Cuántos registros se aceptan por hora, para frenar abusos',
        fields: {
          perIpPerHour: {
            label: 'Registros por persona cada hora',
            hint: 'Se cuenta por red, así que una escuela entera puede compartir este tope.',
          },
          globalPerHour: {
            label: 'Registros en total cada hora',
            hint: 'El tope de toda la plataforma. Al llegar a él, el registro se pausa hasta la siguiente hora.',
          },
        },
      },
      alumni_review_limits: {
        title: 'Topes de la encuesta de exalumnos',
        hint: 'Cuántas respuestas se aceptan por hora, para frenar abusos',
        fields: {
          perIpPerHour: {
            label: 'Respuestas por persona cada hora',
            hint: 'Se cuenta por red, así que una escuela entera puede compartir este tope.',
          },
          globalPerHour: {
            label: 'Respuestas en total cada hora',
            hint: 'El tope de toda la plataforma. Al llegar a él, la encuesta se pausa hasta la siguiente hora.',
          },
        },
      },
      course_cart: {
        title: 'Carrito',
        hint: 'Cuántas cosas caben en una sola compra',
        fields: {
          maxItems: {
            label: 'Cosas por compra',
            hint: 'Cuántos cursos, unidades o clases se pueden pagar juntos. Los mínimos de cobro y el tope de OXXO son montos y se cambian con Ricardo.',
          },
        },
      },
      course_expiry_emails: {
        title: 'Aviso por correo de acceso por vencer',
        hint: 'Manda correos a alumnos. Nace apagado',
        fields: {
          enabled: {
            label: 'Mandar el aviso de acceso por vencer',
            hint: 'Prendido, cada alumno recibe un correo cuando a un curso que compró le faltan 30 días y otro cuando le faltan 7. No le llega a quien ya lo renovó ni a quien se dio de baja de los correos.',
          },
          includeMigration: {
            label: 'Avisar también a los alumnos que llegaron del sitio anterior',
            hint: 'Apagado, solo se avisa de accesos comprados aquí. Prendido, también de los accesos que se migraron del sitio anterior.',
          },
        },
      },
      video_force_youtube: {
        title: 'Respaldo de video con YouTube',
        hint: 'Por si Bunny falla o se queda sin saldo. Nace apagado',
        fields: {
          enabled: {
            label: 'Mostrar los videos desde YouTube',
            hint: 'Prendido, cada parte que también tiene su video en YouTube se ve desde YouTube en lugar de Bunny. La parte que solo está en Bunny sigue en Bunny. Apagado, todo vuelve a Bunny. Pasar los videos a Bunny sigue marcando En Bunny las partes que ya pasaron, aunque mientras esté prendido se vean desde YouTube.',
          },
        },
      },
    },
    /** Lo que se lee, siempre a la vista, en una regla que manda correos a alumnos */
    emailsNote:
      'Esta regla manda correos a alumnos. Para que salgan hace falta además que el envío de correos esté prendido en Configuración, que este tipo de correo no esté en pausa y que la tarea diaria del aviso esté programada en el servidor. Llega programada con la actualización del servidor de la apertura si para entonces esta regla sigue apagada. Si ya está prendida, programarla es un paso aparte con Ricardo.',
    /** Lo que se confirma antes de prender una regla que manda correos, o de ampliar a quién le llegan */
    emailsConfirm: {
      title: '¿Mandar correos a los alumnos?',
      body: 'Al guardar, Studiare MANDA CORREOS A ALUMNOS de verdad. Esto es lo que cambia.',
      warning:
        'Con el envío de correos prendido, el aviso sale solo desde la siguiente pasada diaria a todos los alumnos con un acceso por vencer. Un correo que ya salió no se puede recuperar. Si no estás seguro, cancela.',
      confirm: 'Sí, mandar los correos',
    },
    /** Lo que se lee, siempre a la vista, en el respaldo de video con YouTube */
    videoNote:
      'Úsalo solo si Bunny no está entregando los videos. En YouTube la dirección del video no vence ni está atada a Studiare, así que quien la copie puede verlo fuera de la plataforma. Quién ve cada clase no cambia, se siguen revisando la sesión, el dispositivo, la suspensión y el acceso.',
    /** Lo que se confirma antes de prender el respaldo con YouTube */
    videoConfirm: {
      title: '¿Mostrar los videos desde YouTube?',
      body: 'Al guardar, cada parte que tiene su video en YouTube se entrega desde YouTube en lugar de Bunny. Esto es lo que cambia.',
      warning:
        'La dirección de YouTube no vence y se puede abrir fuera de Studiare. Quien ya tenía una clase abierta ve el cambio al recargar o al pasar a otra clase. Para volver a Bunny, apaga esta regla.',
      confirm: 'Sí, usar YouTube',
    },
  },
  money: {
    title: 'Reglas de dinero',
    hint: 'Solo lectura',
    note: 'Estas reglas mueven cobros, comisiones o créditos, así que se cambian con Ricardo y no desde aquí. La regalía y los porcentajes de cada promotor sí se cambian en el panel, en Configuración y en Promotores y comisiones.',
    empty: 'Sin valor guardado. Vale el del servidor.',
    items: {
      commissions: 'Comisiones de promotores',
      credits: 'Créditos por invitar',
      billing_rules: 'Reglas de cobro',
      course_checkout: 'Compra de cursos',
      plans: 'Planes',
    },
    /** El nombre de los campos que se conocen. Los demás salen con el nombre que tienen en el servidor */
    fields: {
      availableAfterDays: 'Días para que quede disponible',
      timezone: 'Zona horaria',
      percent: 'Porcentaje',
      expiresMonths: 'Meses de vigencia',
      maxSharePercent: 'Parte de una compra que se paga con créditos, hasta 100 %',
      renewalWindowDays: 'Días de ventana para renovar',
    },
  },
  log: {
    intro:
      'Lo que han hecho los administradores y los instructores, de lo más reciente a lo más antiguo. Solo se lee. Nada de aquí se edita ni se borra.',
    unavailable:
      'La bitácora completa llega con una actualización del servidor, que aplica Ricardo. Mientras tanto, lo de cada persona sigue en su ficha, en Personas.',
    filters: 'Filtros de la bitácora',
    group: 'Tipo de acción',
    allGroups: 'Todas',
    from: 'Desde',
    to: 'Hasta',
    apply: 'Filtrar',
    clear: 'Quitar filtros',
    datesError: 'La fecha inicial va antes de la final.',
    empty: 'No hay acciones con esos filtros.',
    emptyAll: 'Todavía no hay acciones registradas.',
    caption: 'Acciones registradas',
    total: (n: number) => plural(n, 'acción', 'acciones'),
    colWhen: 'Cuándo',
    colWho: 'Quién',
    colWhat: 'Qué hizo',
    colTarget: 'Sobre qué',
    colActions: 'Acciones',
    noActor: 'Cuenta que ya no existe',
    system: 'El sistema',
    noTarget: 'Sin detalle',
    priceHistory: 'Ver precios',
    hidePriceHistory: 'Ocultar precios',
    priceHistoryFor: (label: string) => `Ver el historial de precios de ${label}`,
    groups: {
      prices: 'Precios y productos',
      coupons: 'Cupones',
      royalty: 'Regalía',
      commissions: 'Comisiones y promotores',
      settings: 'Funciones y reglas',
      access: 'Accesos',
      roles: 'Roles',
      accounts: 'Cuentas',
      content: 'Cursos y contenido',
      other: 'Otras',
    },
    roles: {
      owner: 'Dueño',
      admin: 'Administrador',
      instructor: 'Instructor',
      physician: 'Médico',
      student: 'Alumno',
    },
    /** Lo que dice cada acción. Una que no está aquí sale con su nombre del servidor */
    actions: {
      access_granted: 'Dio un acceso',
      access_revoked: 'Quitó un acceso',
      access_revoked_sanction: 'Quitó un acceso por sanción',
      product_created: 'Creó un producto',
      product_updated: 'Cambió un producto',
      price_added: 'Cambió un precio',
      subject_instructor_set: 'Cambió el instructor de un curso',
      alert_attended: 'Atendió un aviso',
      commission_cut_drafted: 'Armó un corte de comisiones',
      commission_cut_closed: 'Cerró un corte de comisiones',
      commission_cut_abandoned: 'Descartó un corte de comisiones',
      commission_payout_recorded: 'Registró un pago de comisiones',
      commission_retried: 'Recalculó una comisión',
      instructor_panel_write: 'Cambió contenido de su curso',
      review_hidden: 'Ocultó una reseña',
      review_shown: 'Volvió a mostrar una reseña',
      // Las de 20270122000002_admin_money_attention.sql
      review_alumni_published: 'Publicó una reseña de egresado',
      review_alumni_hidden: 'Ocultó una reseña de egresado',
      review_alumni_pending: 'Regresó a pendiente una reseña de egresado',
      review_alumni_removed: 'Quitó una reseña de egresado',
      upcoming_waitlist_removed: 'Quitó a alguien de una lista de espera',
      email_requeued: 'Volvió a intentar un correo fallido',
      payment_rechecked: 'Volvió a consultar el pago de una compra',
      // La de 20270122000005_opening_tools.sql. Cada cuenta del lote deja además su renglón de acceso dado
      access_batch_given: 'Dio acceso a varias cuentas',
      booking_url_set: 'Cambió una página de citas',
      instructor_profile_published: 'Publicó un perfil de instructor',
      instructor_profile_unpublished: 'Dejó de publicar un perfil de instructor',
      instructor_profile_saved: 'Guardó un perfil de instructor',
      instructor_photo_saved: 'Cambió una foto de instructor',
      instructor_photo_removed: 'Quitó una foto de instructor',
      instructor_part_approved: 'Aprobó una parte de un perfil',
      instructor_part_hidden: 'Ocultó una parte de un perfil',
      instructor_part_requested: 'Pidió revisión de su perfil',
      blog_post_saved: 'Guardó un artículo',
      blog_post_published: 'Publicó un artículo',
      blog_post_unpublished: 'Dejó de publicar un artículo',
      course_node_approved: 'Aprobó contenido de un curso',
      free_sample_set: 'Cambió una clase de muestra',
      royalty_updated: 'Cambió la regalía',
      // Las de 20270210000001_instructor_payouts.sql
      royalty_month_closed: 'Cerró un mes de regalías',
      royalty_payout_recorded: 'Anotó un pago a un instructor',
      royalty_payout_voided: 'Anuló un pago a un instructor',
      coupon_created: 'Creó un cupón',
      coupon_updated: 'Cambió un cupón',
      coupon_removed: 'Quitó un cupón',
      upcoming_created: 'Creó un curso próximo',
      upcoming_updated: 'Cambió un curso próximo',
      upcoming_listed: 'Cambió la lista de cursos próximos',
      upcoming_removed: 'Quitó un curso próximo',
      // Las de 20270122000004_student_emails.sql
      upcoming_open_notified: 'Avisó por correo que un curso ya abrió',
      access_email_sent: 'Avisó por correo de un acceso dado a mano',
      support_set: 'Cambió el seguimiento de un curso',
      study_group_live_set: 'Cambió un grupo de estudio',
      study_group_renamed: 'Cambió el nombre de un grupo de estudio',
      study_group_member_removed: 'Sacó a un integrante de un grupo de estudio',
      study_group_dissolved: 'Deshizo un grupo de estudio',
      user_deleted: 'Borró una cuenta',
      user_suspended: 'Suspendió una cuenta',
      user_unsuspended: 'Levantó una suspensión',
      lesson_archived: 'Archivó una clase',
      setting_updated: 'Cambió una regla',
      role_changed: 'Cambió un rol',
      promoter_add: 'Nombró a un promotor',
      promoter_update: 'Cambió las comisiones de un promotor',
      promoter_revoke: 'Dio de baja a un promotor',
    },
    unknownAction: (action: string) => `Acción ${action}`,
    flagOn: 'Prendió una función',
    flagOff: 'Apagó una función',
    /** Lo que se lee bajo la acción, armado con los números que guardó la bitácora */
    priceChange: (from: string, to: string) => `De ${from} a ${to}`,
    priceFirst: (to: string) => `Primer precio, ${to}`,
    roleChange: (from: string, to: string) => `De ${from} a ${to}`,
    roleFirst: (to: string) => `Quedó como ${to}`,
    promoterRates: (direct: string, second: string) =>
      `Directa ${direct} %, segundo nivel ${second} %`,
    accessUntil: (date: string) => `Hasta el ${date}`,
    batchGiven: (given: number, already: number, missing: number, date: string | null) =>
      `${plural(given, 'cuenta', 'cuentas')} con acceso nuevo${date === null ? '' : ` hasta el ${date}`}, ${plural(already, 'ya lo tenía', 'ya lo tenían')} y ${plural(missing, 'correo', 'correos')} sin cuenta`,
    monthClosed: (month: string) => `Cierre de ${month}`,
    payoutOf: (amount: string, month: string) => `${amount} del cierre de ${month}`,
    royaltyParts: (parts: number, total: string) =>
      `${plural(parts, 'parte', 'partes')}, ${total} % en total`,
    settingChange: (label: string, from: string, to: string) => `${label}, de ${from} a ${to}`,
    settingField: (label: string) => `${label} cambió`,
    settingFrom: (month: string) => `Vale desde ${month}`,
    settingMany: (n: number) => plural(n, 'campo cambió', 'campos cambiaron'),
    settingRemoved: 'Se quitó el valor guardado',
    settings: {
      registration_open: 'Registro abierto',
      email_delivery: 'Envío de correos',
      // La de 20270122000005_opening_tools.sql. La bitácora dice que cambió, no lo que dice el aviso
      site_notice: 'Aviso para todos',
      // La de 20270206000001_royalty_taxes.sql. Se cambia en Ventas, en Regalías del mes
      royalty_taxes: 'Tasas del reporte de regalías',
      // Las tres que siguen son de la edición que está en pausa. Un renglón viejo de la bitácora lo dice, para que
      // no se confunda con algo de los cursos
      admin_overrides: 'Umbrales de la edición en pausa',
      bank_goal: 'Meta del banco de preguntas, de la edición en pausa',
      bank_limits: 'Límites del banco de preguntas, de la edición en pausa',
    },
    settingFields: {
      value: 'Valor',
      enabled: 'Prendido',
      paused: 'Correos en pausa',
      text: 'Texto',
      tone: 'Tono',
      ivaPct: 'IVA que ya trae el precio, en %',
      isrWithholdingPct: 'Retención de ISR, en %',
      ivaWithholdingPct: 'Retención de IVA, en %',
    },
  },
  prices: {
    title: (label: string) => `Historial de precios de ${label}`,
    empty: 'Este producto no tiene precios registrados.',
    current: 'Vigente',
    colSince: 'Desde',
    colAmount: 'Precio',
    colBilling: 'Cobro',
    billing: {
      one_time: 'Un solo pago',
      month: 'Cada mes',
      year: 'Cada año',
    },
  },
  ledger: {
    title: 'Libro de comisiones',
    hint: 'Cada ganancia, reversa y pago, renglón por renglón',
    intro:
      'El libro solo se agrega. Ningún renglón se edita ni se borra, y el saldo de cada promotor sale de sumarlos.',
    empty: 'El libro todavía no tiene renglones.',
    colDate: 'Fecha',
    colPromoter: 'Promotor',
    colKind: 'Movimiento',
    colDetail: 'Detalle',
    colAmount: 'Monto',
    kinds: {
      accrual: 'Ganancia',
      reversal: 'Reversa',
      payout: 'Pago',
    },
    levels: {
      direct: 'Invitado directo',
      second: 'Segundo nivel',
    },
    reasons: {
      refund: 'Por devolución',
      chargeback: 'Por contracargo',
    },
    accrual: (level: string, pct: string, base: string) => `${level}, ${pct} % de ${base}`,
    availableOn: (date: string) => `Disponible desde el ${date}`,
    reference: (reference: string) => `Referencia ${reference}`,
  },
} as const;
