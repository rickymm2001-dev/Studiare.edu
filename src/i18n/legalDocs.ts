// Aviso de privacidad, términos y condiciones, política de devoluciones y acuerdo de promotores de Studiare
// pregrado (bloque G2 del plan de pregrado, 4.9). Son un BORRADOR escrito para que lo revise un abogado
// antes de cobrar a alumnos reales. La app muestra el aviso, los términos y la política de devoluciones como
// páginas, y docs/legal exporta los cuatro documentos con este mismo texto, para que el abogado revise
// exactamente lo que ve el alumno. El acuerdo de promotores no se muestra en la app. Lo firma cada
// promotor por separado.
//
// El responsable es una persona física. Su nombre y su domicilio no se escriben aquí. Salen de
// VITE_LEGAL_NAME y VITE_LEGAL_ADDRESS (src/config/legal.ts) y entran por las marcas {nombre},
// {domicilio}, {contactoPrivacidad} y {contactoSoporte}. Lo que decide el abogado, el contador o Ricardo
// entra por marcas como {reembolsos}, {jurisdiccion}, {migrados}, {baseComision} o {retenciones}, que las
// lista src/features/legal/fillLegal.ts. Lo que falta nunca se le muestra al alumno como marca. Ahí lee un
// texto neutro, o la línea no se muestra.
//
// Ninguna cifra de precio va en estos textos. El precio vigente se muestra en la tienda antes de pagar y
// vive en product_prices. Los plazos y los porcentajes de las reglas sí van, porque son reglas y no precios
// (12 meses de acceso, 7 días, 10 % visto, 18 años, comisiones de 20 y 10 %). Trato de tú, frases cortas y
// sin promesas que el producto no cumpla. Si cambia lo que se hace con los datos, cambia este texto y sube
// la versión. La lista de cambios de G2 está en docs/legal/CAMBIOS-G2.md y las preguntas para el abogado y
// el contador en docs/legal/PREGUNTAS-ABOGADO-Y-CONTADOR.md. Los textos de la audiencia ENARM, de antes de
// G2, están archivados en legalDocs.enarm.ts.
//
// Vive aparte de src/i18n/legal.ts para que el texto completo solo cargue con la página legal, que el
// router abre en diferido, y no pese en el JavaScript inicial (presupuesto de 300 KB, B11).

import { PRIVACY_NOTICE_VERSION } from '../config/legal.ts';

export interface LegalSection {
  id: string;
  title: string;
  paragraphs?: readonly string[];
  bullets?: readonly string[];
}

export interface LegalDoc {
  title: string;
  /** Versión del documento. La del aviso de privacidad es la que acepta el alumno */
  version: string;
  /** Fecha de la versión, en texto, como se lee en la página */
  updated: string;
  intro: readonly string[];
  sections: readonly LegalSection[];
}

const privacy: LegalDoc = {
  title: 'Aviso de privacidad',
  version: PRIVACY_NOTICE_VERSION,
  updated: '22 de diciembre de 2026',
  intro: [
    'En Studiare cuidamos tus datos. Este aviso explica quién los trata, cuáles son, para qué los usamos, con quién se comparten y cómo ejerces tus derechos. Si algo no queda claro, escríbenos.',
    'Studiare vende cursos en línea de ciencias básicas para estudiantes de medicina de pregrado y te da herramientas para estudiarlos.',
  ],
  sections: [
    {
      id: 'responsable',
      title: 'Quién es el responsable',
      paragraphs: [
        'El responsable de tus datos personales es {nombre}. Es una persona física.',
        'Su domicilio es {domicilio}.',
        'Para cualquier duda sobre este aviso o sobre tus datos, escribe {contactoPrivacidad}.',
      ],
    },
    {
      id: 'datos',
      title: 'Qué datos tratamos',
      paragraphs: [
        'Tratamos los datos de la lista. No tratamos datos sensibles de salud tuyos, porque los textos médicos de los cursos son material de estudio y no información sobre ti.',
      ],
      bullets: [
        'Cuenta. Tu correo y tu contraseña. La contraseña la guarda de forma protegida el proveedor de autenticación, y Studiare nunca la ve.',
        'Nombre completo y universidad. Son opcionales. Los puedes dar al completar tu registro o en tu Perfil, y los cambias o los quitas cuando quieras. Los ven tú y el equipo que administra Studiare. Tus instructores ven tu nombre completo solo si lo aceptas, y solo en las fechas importantes que hagas visibles para ellos, como se explica abajo. En lo demás ven tu alias. No ven tu universidad. Los demás alumnos ven tu alias.',
        'Edad mínima. Al crear tu cuenta confirmas que tienes 18 años o más. Guardamos solo la fecha y la hora en que lo confirmaste, no tu fecha de nacimiento.',
        'Dispositivos. Tu cuenta solo puede estar abierta en un dispositivo a la vez. Guardamos un identificador de cada dispositivo donde la abres, cuándo lo registraste, la última vez que lo usaste y cuándo lo diste de baja. Si entras desde un dispositivo nuevo, te mandamos un código a tu correo.',
        'Avance en las clases. Cuánto ves de cada clase y hasta dónde llegaste, para mostrarte tu avance en Mis cursos y para saber qué parte de lo que compraste viste, que es lo que decide la devolución. También guardamos qué clases abres y cuándo.',
        'Marca de agua. Mientras ves un video, la plataforma pone sobre el reproductor tu correo. Sirve para desalentar que se comparta o se grabe el contenido y para saber de qué cuenta salió una copia si llega a pasar.',
        'Cuestionarios. Tus respuestas, tu calificación y la fecha de cada intento.',
        'Apuntes y repaso. Lo que escribes en tus apuntes y tarjetas y cómo te va en el repaso espaciado, para que sigas tu estudio. Se guarda en tu dispositivo y se sincroniza con tu cuenta.',
        'Fechas importantes. Los exámenes y las otras fechas que registras en tu Calendario, con su tipo, su materia, su día y la nota que escribas. No pongas en la nota datos de salud ni datos de otras personas. En cada una eliges si es solo para ti o visible para el instructor de la materia. Las visibles se le muestran mientras tengas acceso vigente a su curso, con tu nombre completo si lo aceptaste de forma expresa, o con tu alias si no lo aceptaste o no lo has dado. Tu aceptación vale para todas tus fechas visibles y también si la materia cambia de instructor. El instructor solo puede usarlas para planear y acompañar su materia. Guardamos cuándo lo aceptaste y cuándo lo retiraste. Lo puedes retirar cuando quieras en el Calendario, y desde ese momento tus fechas salen con tu alias. El administrador de Studiare también puede ver las fechas visibles, con la misma regla sobre tu nombre. Las que son solo para ti no se le muestran a ninguno de los dos. Las cambias o las borras cuando quieras en el Calendario, y se borran si borras tus datos o eliminas tu cuenta. Al borrar tus datos conservamos solo la constancia de tu aceptación, con la frase que aceptaste, cuándo la diste y cuándo la retiraste, hasta que elimines tu cuenta.',
        'Compras. Qué compraste, la fecha, el monto cobrado, el método de pago y su estado, los créditos que usaste y el acceso que se activó con su fecha de vencimiento. Los pagos los procesan Mercado Pago o Stripe, según la forma de pago que elijas. Nunca vemos ni guardamos los datos de tu tarjeta, que se quedan con quien procesa el pago. Si pides una devolución de un pago hecho en OXXO o por SPEI, también la cuenta bancaria a la que te la transferimos.',
        'Créditos Studiare. De dónde viene cada crédito, cuántos usaste y cuándo vence cada uno.',
        'Quién invitó a quién. Si llegaste con un enlace de invitación, guardamos con qué enlace creaste tu cuenta, quién te invitó y, si esa cadena de invitaciones llega a un promotor, quién es. Se guarda una sola vez, al crear tu cuenta, y no cambia. No ves quién es el promotor. Quien te invitó no ve tu nombre ni tu correo.',
        'Factura. Solo si pides una factura (CFDI), tu RFC, tu nombre o razón social, tu régimen fiscal, el código postal de tu domicilio fiscal, el uso del CFDI y el correo donde quieres recibirla. Las facturas se hacen a mano y a solicitud. Usamos estos datos solo para emitir esa factura.',
        'Soporte. Lo que nos escribes por correo o por WhatsApp, y tu número de WhatsApp si nos escribes por ahí.',
        'Datos técnicos. La zona horaria, los avisos de seguridad de tu sesión y el registro de acceso del proveedor de autenticación, con la dirección IP desde la que entras.',
        'Si eres promotor. Además de lo anterior, tu nombre completo y los datos fiscales y bancarios que se necesiten para pagarte tus comisiones, y el registro de esas comisiones. Las condiciones están en el acuerdo de promotores que firmas aparte.',
        'Si eres instructor. Además de lo anterior, tu perfil de instructor, con el nombre que quieres mostrar, tu semblanza, tu foto y, si los das, tu disciplina, tu cédula profesional, tu universidad y tu fecha de nacimiento. Todo eso sale en tu página pública, que cualquiera puede ver, cuando un administrador lo autoriza, menos tu fecha de nacimiento, que no se publica y solo la ven tú y el equipo que administra Studiare.',
        'Registro anticipado de un curso. Si te registras para saber cuándo abre un curso, tu nombre, tu correo, para qué te interesa el curso y, si quieres decirla, tu etapa de formación, que es opcional. Guardamos además el código de invitación con el que llegaste, si lo hubo, y una huella de la red desde la que te registraste, que no es tu dirección IP y sirve para frenar abusos. No necesitas cuenta para registrarte.',
        'Encuesta de exalumnos. Si la contestas, tu nombre, quién te dio clase, las materias que tomaste, tus estrellas, tu reseña, si te interesa el curso de Investigación y, si quieres darlo, tu correo. Guardamos además una huella de la red desde la que contestaste, que no es tu dirección IP y sirve para frenar abusos. Si dices que te interesa Investigación, tu nombre y tu correo pasan también al registro anticipado de ese curso. No necesitas cuenta para contestar.',
      ],
    },
    {
      id: 'migrados',
      title: 'Si ya eras alumno de studiare.mx',
      paragraphs: [
        'Si comprabas cursos en studiare.mx, trasladamos a esta plataforma tu correo y tus compras para darte acceso a lo que ya habías comprado. Te mandamos un correo con un enlace para crear tu contraseña.',
        'Estos datos solo pasan por Supabase y por Resend, que envía el correo. No se mandan a ningún otro servicio.',
        'Antes de que uses la plataforma por primera vez te pedimos que leas y aceptes este aviso.',
      ],
    },
    {
      id: 'finalidades',
      title: 'Para qué los usamos',
      paragraphs: ['Para lo que necesitamos hacer para darte el servicio.'],
      bullets: [
        'Crear y mantener tu cuenta, confirmar que tienes la edad mínima y que solo tú entres a ella.',
        'Reconocer tu cuenta cuando nos escribes o la revisamos, y saber en qué universidades estudian nuestros alumnos, si nos diste tu nombre completo y tu universidad.',
        'Cobrar tus compras, activar tu acceso por 12 meses y mostrarte tus cursos, videos, archivos y cuestionarios.',
        'Cuidar que la cuenta no se comparta, con la sesión única, el código para dispositivos nuevos y la marca de agua de los videos.',
        'Cuidar que el contenido no se grabe ni se reparta. Con el registro de las clases que abres, la plataforma puede avisar al equipo cuando una cuenta abre casi todas las clases de un curso en poco tiempo, para que lo revise.',
        'Calcular qué parte de lo que compraste has visto, para aplicar la regla de devolución.',
        'Llevar tus créditos Studiare y, si eres promotor, tus comisiones, y saber quién invitó a quién para calcularlos.',
        'Darte tus herramientas de estudio, como apuntes, repaso espaciado y cuestionarios.',
        'Mostrarte tus fechas importantes en todos tus dispositivos y mostrarle a tu instructor las que hagas visibles, con tu nombre completo si lo aceptaste, para que sepa cuándo son los exámenes de sus alumnos y de quién es cada uno.',
        'Mandarte los correos que necesita tu cuenta, como la confirmación de compra, el acceso activado, la ficha de OXXO o los datos de SPEI, recuperar tu contraseña y el código de un dispositivo nuevo.',
        'Atender tus mensajes de soporte, devoluciones y aclaraciones, y emitir tu factura si la pides.',
        'Cuidar la seguridad de la plataforma y prevenir abusos, como el fraude o compartir cuentas.',
        'Si te registraste anticipadamente a un curso, mandarte por correo tu código de descuento, si alcanzaste uno, y avisarte cuando el curso abra.',
        'Si contestaste la encuesta de exalumnos y lo aceptaste, publicar en la página de cada materia que marcaste tu nombre, quién te dio clase, tus estrellas, tu reseña y la fecha, después de que el equipo la revise. Tu correo no se publica.',
        'Si eres instructor, presentarte a los alumnos en tu página pública con tu formación y tus cursos, y pedirte que actualices tu semblanza o tu foto. Tu fecha de nacimiento la usamos solo en nuestro registro interno de instructores.',
        'Responder a tus solicitudes y cumplir obligaciones legales y fiscales.',
      ],
    },
    {
      id: 'limites',
      title: 'Lo que no hacemos',
      paragraphs: [
        'No vendemos tus datos. No los usamos para publicidad de otras empresas.',
        'Hoy Studiare no usa inteligencia artificial con tus datos ni mide tu uso con herramientas de analítica de terceros.',
        'Si agregamos una función que trate tus datos de otra manera, como una función con inteligencia artificial, actualizamos este aviso antes de usarla y te pedimos aceptarlo de nuevo.',
      ],
    },
    {
      id: 'terceros',
      title: 'Con quién compartimos tus datos',
      paragraphs: [
        'Los compartimos con proveedores que nos ayudan a operar la plataforma, que los tratan por encargo nuestro y solo para su tarea. Algunos los guardan fuera de México, por ejemplo en Estados Unidos. Aparte de ellos, tu instructor y el administrador de Studiare ven las fechas de tu Calendario que hagas visibles, y las autoridades reciben lo que la ley les permita pedir.',
        'Que tu instructor vea tu nombre completo depende de ti. Solo pasa si marcas la casilla del Calendario. Puedes negarte o retirarla después, y eso no cambia tu acceso ni tus cursos.',
      ],
      bullets: [
        'Supabase, que aloja la base de datos, el inicio de sesión, los archivos de los cursos y las funciones del servidor. Guarda lo que se explica arriba, como tu correo, tus compras y tu avance.',
        'Mercado Pago, que procesa los pagos con tarjeta, OXXO y SPEI. Recibe tu correo, qué compras, el monto y el identificador de la compra, y lo que escribes en su página de pago, como los datos de tu tarjeta. Trata esos datos también con su propio aviso de privacidad.',
        'Stripe, que procesa los pagos con Apple Pay y Google Pay cuando están disponibles. Recibe tu correo y el identificador de tu cuenta para ligar el pago, y los datos de pago que le entrega tu billetera. Stripe también usa señales de tu aparato para prevenir fraude.',
        'Bunny, que guarda y entrega los videos. Recibe los datos técnicos de tu conexión, como la dirección IP, para entregarte el video. La marca de agua con tu correo se pone en tu pantalla, encima del reproductor.',
        'Resend, que envía los correos de la plataforma. Recibe tu correo y el texto de cada correo. No medimos si los abres ni si das clic.',
        'Cloudflare, que aloja y entrega la página y administra el nombre del sitio. Ve datos técnicos de tu conexión, como la dirección IP, y puede guardar registros técnicos de seguridad. Puede tratar datos fuera de México.',
        'Tu instructor. Ve las fechas importantes de su materia que hagas visibles, con tu nombre completo si lo aceptaste y si no con tu alias. No ve tu correo ni tu teléfono.',
        'Autoridades, cuando una ley o una orden de autoridad competente lo exija.',
      ],
    },
    {
      id: 'derechos',
      title: 'Tus derechos y cómo ejercerlos',
      paragraphs: [
        'Tienes derecho a acceder a tus datos, rectificarlos, cancelarlos y oponerte a que se usen, y a retirar tu consentimiento.',
      ],
      bullets: [
        'Acceder. En Configuración, sección Privacidad, descargas tus datos de estudio. Para una copia de lo demás, como tus compras, tus accesos o tu avance en las clases, escribe {contactoPrivacidad}.',
        'Rectificar. Cambias tus datos de cuenta en Configuración. Para cambiar tu correo o los datos de una factura, escribe {contactoPrivacidad}.',
        'Cancelar. En Configuración, sección Privacidad, borras tus datos de estudio. Si no has comprado cursos en esta plataforma, ahí también puedes eliminar tu cuenta completa. Al eliminarla pierdes el acceso que tengas a los cursos, aunque siga vigente. Si compraste un curso en esta plataforma, tu cuenta no se elimina desde la página, porque conservamos el registro de tus compras. En ese caso escribe {contactoPrivacidad} y te decimos qué pasa con tus datos. Lo que la ley fiscal nos obliga a conservar, como los registros de tus pagos y las facturas emitidas, se queda el tiempo que ella exige.',
        'Oponerte o retirar tu consentimiento. Escribe {contactoPrivacidad} y dinos qué quieres dejar de permitir. Algunos datos son necesarios para darte el servicio, y sin ellos no podemos mantener tu cuenta.',
        'Por escrito. Escribe {contactoPrivacidad} con tu nombre y lo que pides. Te respondemos a más tardar en 20 días hábiles y, si tu solicitud procede, la cumplimos dentro de los 15 días hábiles siguientes a la respuesta. La ley permite ampliar cada plazo una sola vez, por el mismo tiempo y con una razón que te explicamos. No tiene costo.',
      ],
    },
    {
      id: 'conservacion',
      title: 'Cuánto tiempo los conservamos',
      paragraphs: [
        'Conservamos tus datos mientras tengas cuenta. Si eliminas tu cuenta, quitamos de nuestra base los datos que se explican arriba, salvo los que la ley nos obliga a conservar. Los registros de tus pagos, de tus créditos y de las comisiones de quien te invitó solo se agregan y no se editan, y se conservan el tiempo que exige la ley fiscal. Los cobros que ya procesaron Mercado Pago o Stripe se conservan allá, y las facturas ya emitidas, el tiempo que exige la ley fiscal.',
        'Los datos del registro anticipado de un curso se conservan hasta que pidas tu baja. Puedes pedirla cuando quieras escribiendo {contactoPrivacidad}, y entonces borramos tu registro.',
        'Tu respuesta a la encuesta de exalumnos se conserva hasta que pidas que la borremos, escribiendo {contactoPrivacidad}. Entonces quitamos tu reseña de la página y borramos también tu correo de la encuesta.',
      ],
    },
    {
      id: 'almacenamiento',
      title: 'Cookies y almacenamiento en tu navegador',
      paragraphs: [
        'Studiare guarda en tu navegador tu sesión, tus datos de estudio y tus preferencias, para funcionar sin conexión. No usamos cookies de publicidad ni de rastreo. Cuando pagas, Mercado Pago o Stripe pueden guardar en tu navegador identificadores propios para prevenir fraude, y el reproductor de video puede guardar datos técnicos propios para reproducir.',
      ],
    },
    {
      id: 'menores',
      title: 'Personas menores de edad',
      paragraphs: [
        'Studiare es para personas de 18 años o más, y al crear tu cuenta lo confirmas. Si crees que una persona menor de edad creó una cuenta, escríbenos y la eliminamos.',
      ],
    },
    {
      id: 'cambios',
      title: 'Cambios a este aviso',
      paragraphs: [
        'Si cambia lo que hacemos con tus datos, actualizamos este aviso, cambiamos su fecha y su versión, y te pedimos aceptarlo de nuevo. La versión que aceptaste queda guardada con la fecha en que la aceptaste.',
      ],
    },
  ],
};

const terms: LegalDoc = {
  title: 'Términos y condiciones',
  version: '2026-12-22',
  updated: '22 de diciembre de 2026',
  intro: [
    'Estos términos son el acuerdo entre tú y {nombre} sobre el uso de Studiare. Al crear tu cuenta aceptas lo que dicen. Léelos con calma.',
  ],
  sections: [
    {
      id: 'servicio',
      title: 'Qué es Studiare y qué no es',
      paragraphs: [
        'Studiare vende cursos en línea de ciencias básicas para estudiantes de medicina de pregrado, y te da herramientas para estudiarlos, como clases en video, cuestionarios, apuntes y repaso espaciado.',
        'No es un servicio médico ni da consejo médico. Los videos, los archivos, los cuestionarios y las explicaciones son material de estudio y pueden contener errores. Antes de tomar una decisión clínica real, consulta una fuente oficial.',
        'Studiare no garantiza que apruebes tus materias ni tus exámenes.',
      ],
    },
    {
      id: 'cuenta',
      title: 'Tu cuenta',
      bullets: [
        'Edad mínima. Debes tener 18 años o más y darnos datos verdaderos. Al crear tu cuenta lo confirmas.',
        'La cuenta es personal. No la compartas, no la prestes ni la vendas.',
        'Una sola sesión. Solo hay una sesión activa a la vez. Si entras en otro dispositivo, se cierra la anterior.',
        'Tus dispositivos. Puedes entrar desde cualquiera de tus dispositivos, uno a la vez. En Configuración, Dispositivos ves el historial de dónde se ha abierto tu cuenta. En un dispositivo nuevo te pedimos un código que mandamos a tu correo.',
        'Cuida el acceso a tu correo y a tu contraseña, porque con ellos entras a Studiare. Avísanos si crees que alguien más entró.',
      ],
    },
    {
      id: 'compras',
      title: 'Qué compras y cuánto dura tu acceso',
      paragraphs: [
        'En Studiare compras una clase, un bloque o una materia completa. Un bloque incluye sus clases y una materia incluye sus bloques.',
        'El precio vigente se muestra en pesos mexicanos antes de que pagues y ya incluye los impuestos. No va en estos términos porque puede cambiar. El precio que viste al pagar es el que se te cobra.',
      ],
      bullets: [
        'Pago único. Cada compra es un solo pago. No se renueva ni se vuelve a cobrar.',
        'Acceso de 12 meses. Toda compra da 12 meses de acceso al contenido que compraste y a las herramientas de estudio, contados desde que se activa tu acceso. Al terminar, el acceso se cierra y no se te cobra nada.',
        'Puedes ver en Mis cursos lo que tienes vigente y la fecha en que vence.',
      ],
    },
    {
      id: 'migrados',
      title: 'Si ya eras alumno de studiare.mx',
      paragraphs: [
        'Si compraste cursos en studiare.mx antes de esta plataforma, trasladamos tu cuenta y tus compras para que sigas estudiando lo que compraste. Te mandamos un correo para crear tu contraseña.',
        '{migrados}',
      ],
    },
    {
      id: 'pagos',
      title: 'Formas de pago',
      paragraphs: [
        'Pagas con tarjeta, en efectivo en OXXO o por transferencia SPEI. Esos pagos los procesa Mercado Pago. Si tu carrito muestra los botones de Apple Pay o Google Pay, esos pagos los procesa Stripe.',
      ],
      bullets: [
        'Tarjeta. Tu acceso se activa en cuanto se confirma el pago.',
        'OXXO y SPEI. Te damos una ficha o los datos de la transferencia, y tu acceso se activa cuando el pago llega. Si la ficha vence sin que pagues, no se te cobra nada y la compra no se activa.',
        'No guardamos los datos de tu tarjeta. Se quedan con quien procesa el pago.',
      ],
    },
    {
      id: 'facturas',
      title: 'Facturas',
      paragraphs: [
        'Por ahora las facturas se hacen a mano y solo si las pides. Escribe {contactoSoporte} con tus datos fiscales y la compra que quieres facturar.',
        'Quien emite la factura es el responsable, como persona física. Su régimen fiscal es {regimenFiscal}.',
      ],
    },
    {
      id: 'suscripciones',
      title: 'Suscripciones',
      paragraphs: [
        'Además de comprar cursos sueltos, habrá suscripciones mensuales y anuales, llamadas Pro y Ultra y, más adelante, Max. Lo que incluye cada una y su precio se muestran antes de que contrates.',
      ],
      bullets: [
        'Una suscripción se renueva sola al terminar cada periodo, con el mismo medio de pago, hasta que la canceles. Antes de pagar te decimos la fecha y el monto del primer cobro.',
        'Cancelas cuando quieras desde tu cuenta. Conservas la suscripción hasta que termine el periodo que ya pagaste y no se te vuelve a cobrar.',
        'Si no se puede cobrar una renovación, te avisamos para que actualices tu forma de pago. Si al final no se logra, tu suscripción termina.',
        'Las compras de cursos sueltos no son suscripciones y no se renuevan.',
      ],
    },
    {
      id: 'creditos',
      title: 'Créditos Studiare',
      paragraphs: [
        'Los créditos son un descuento que se gana al invitar a otras personas. Estas son sus reglas.',
      ],
      bullets: [
        'Un crédito vale un peso mexicano de descuento dentro de Studiare.',
        'Solo sirven para pagar cursos o suscripciones dentro de la plataforma.',
        'No son dinero ni un saldo que te debamos. No se pueden transferir a otra persona, ni cambiar por dinero, ni retirar.',
        'Cada crédito vence a los 12 meses. Un crédito vencido ya no se puede usar.',
        'Tu carrito te dice qué parte de cada compra puedes cubrir con créditos y si se juntan con un cupón. Cuando se juntan, primero se descuenta el cupón y después los créditos. Lo que falte se paga en dinero.',
        'Si entre el cupón y los créditos cubres todo, tu total es cero. No pagas nada y recibes el mismo acceso que si hubieras pagado en dinero.',
        'Lo que cubres con un cupón o con créditos no le da créditos a quien te invitó. Solo cuenta lo que pagas en dinero.',
        'Ganas créditos cuando una persona que invitaste con tu enlace paga una compra. Recibes el equivalente al 10 % de lo que esa persona pagó en dinero. Los créditos se te entregan cuando terminan los 7 días naturales que esa persona tiene para pedir su devolución.',
        'Si ese pago se devuelve, los créditos que originó se cancelan.',
        'Una cuenta queda ligada al primer enlace con el que se creó, y eso no cambia. Un enlace que abras después de tener cuenta no cambia nada.',
        'Si se devuelve una compra que pagaste toda o en parte con créditos, esos créditos regresan a tu cuenta como créditos, con la fecha de vencimiento que ya tenían, y nunca como dinero. En dinero solo se devuelve lo que pagaste en dinero.',
      ],
    },
    {
      id: 'devoluciones',
      title: 'Devoluciones',
      paragraphs: [
        'Tienes 7 días naturales desde que se confirma tu pago para pedir la devolución completa, si viste menos del 10 % del contenido que compraste. La regla completa, con la forma de pedirla, está en la política de devoluciones.',
        'Fuera de esa regla. {reembolsos}',
        'Si un cobro sale mal o no lo reconoces, escribe {contactoSoporte} y lo revisamos.',
      ],
    },
    {
      id: 'pagos-a-terceros',
      title: 'Lo que Studiare paga a instructores y promotores',
      paragraphs: [
        'Tu compra es con {nombre}, no con el instructor ni con quien te invitó. Tus dudas, tus devoluciones y tus facturas las atiende Studiare.',
        'Studiare tiene acuerdos aparte con sus instructores y sus promotores para pagarles una parte de las ventas. Esos pagos no te aplican a ti. No agregan ningún cobro al precio que viste ni te dan derecho a recibirlos.',
      ],
    },
    {
      id: 'uso',
      title: 'Cómo puedes usar la plataforma',
      paragraphs: [
        'Tu uso es personal y para estudiar. Los videos llevan tu correo como marca de agua, para saber de qué cuenta sale una copia. Está prohibido',
      ],
      bullets: [
        'Compartir tu cuenta, o dejar que otra persona la use.',
        'Grabar, capturar, descargar, copiar, revender, publicar o repartir los videos, los archivos, los cuestionarios o cualquier otro contenido de los cursos.',
        'Quitar, tapar o alterar la marca de agua.',
        'Saltarte la sesión única.',
        'Usar programas para automatizar el uso o para bajar contenido en masa, o probar la seguridad sin permiso.',
        'Crear cuentas falsas, o invitarte a ti mismo, para ganar créditos o comisiones.',
        'Subir contenido sobre el que no tengas derechos, o que sea ilegal u ofensivo.',
        'Intentar entrar a la cuenta de otra persona.',
      ],
    },
    // Lo que pasa si alguien graba o reparte el contenido (17 de diciembre de 2026). La primera frase describe lo que
    // hace el reproductor de src/features/video, tapar el video con los atajos de captura y avisar al equipo por
    // consumo raro. Si eso cambia, cambia esta frase y la finalidad que lo nombra en el aviso de privacidad
    {
      id: 'copias',
      title: 'Si grabas o compartes el contenido',
      paragraphs: [
        'La plataforma oculta el video cuando detecta un atajo de teclado para capturar la pantalla, y puede avisar al equipo cuando una cuenta abre casi todas las clases de un curso en poco tiempo.',
        'Si detectamos que grabaste, capturaste o compartiste contenido de los cursos, o que de tu cuenta salió una copia, podemos suspender o cerrar tu cuenta y quitarte el acceso a lo que compraste.',
        'Estas medidas no te dan derecho a una devolución, salvo la que ya te corresponda por la política de devoluciones o la que la ley te reconozca.',
        'Pediremos a las plataformas donde aparezcan las copias, como Telegram, Google Drive o YouTube, que las retiren, y podremos ejercer las acciones legales que correspondan por derechos de autor.',
      ],
    },
    {
      id: 'contenido',
      title: 'Contenido y propiedad intelectual',
      paragraphs: [
        'La plataforma, su diseño, su software y los videos, archivos y cuestionarios de los cursos son de {nombre} o de sus autores, que le dan licencia. Te damos permiso personal, que no puedes ceder a nadie, de usarlos para estudiar mientras tu acceso esté vigente, y nada más.',
        'Lo que tú creas, como tus apuntes y tus tarjetas, sigue siendo tuyo. Nos das permiso de guardarlo y procesarlo solo para darte el servicio, y no lo compartimos con otras personas sin tu consentimiento.',
      ],
    },
    {
      id: 'disponibilidad',
      title: 'Disponibilidad y cambios',
      paragraphs: [
        'Hacemos lo posible por que la plataforma funcione siempre, pero no podemos prometer que no tendrá fallas ni interrupciones. Podemos mejorar, cambiar o quitar funciones y reorganizar los cursos, avisándote cuando afecte a lo que compraste.',
        'Si incumples estos términos, podemos suspender o cerrar tu cuenta.',
      ],
    },
    {
      id: 'responsabilidad',
      title: 'Límites de nuestra responsabilidad',
      paragraphs: [
        'En la medida que la ley lo permite, no respondemos por decisiones que tomes con base en el material de estudio ni por tus resultados en tus materias o exámenes. Nuestra responsabilidad frente a ti se limita, como máximo, a lo que hayas pagado en los últimos 12 meses.',
      ],
    },
    {
      id: 'cambios',
      title: 'Cambios a estos términos',
      paragraphs: [
        'Si los cambiamos, publicamos la versión nueva aquí con su fecha y te avisamos. Si sigues usando Studiare después de un cambio, aceptas la versión nueva. Si no estás de acuerdo, puedes dejar de usarlo y, si no has comprado cursos en esta plataforma, eliminar tu cuenta. Si compraste un curso aquí, tu cuenta no se elimina desde la página, porque conservamos el registro de tus compras. En ese caso escribe {contactoPrivacidad} y te decimos qué pasa con tus datos.',
      ],
    },
    {
      id: 'ley',
      title: 'Soporte y ley aplicable',
      paragraphs: [
        'Para dudas, cobros, devoluciones o quejas, escribe {contactoSoporte}. Casi siempre se resuelve ahí.',
        'También atendemos por WhatsApp, {whatsapp}.',
        'Estos términos se rigen por las leyes de México.',
        'Tribunales. {jurisdiccion}',
      ],
    },
  ],
};

const refunds: LegalDoc = {
  title: 'Política de devoluciones',
  version: '2026-12-08',
  updated: '8 de diciembre de 2026',
  intro: [
    'Esta política explica cuándo te devolvemos tu dinero y cómo pedirlo. Va junto con los términos y condiciones.',
  ],
  sections: [
    {
      id: 'regla',
      title: 'Devolución completa en 7 días',
      paragraphs: [
        'Puedes pedir la devolución completa de una compra si se cumplen las dos cosas.',
      ],
      bullets: [
        'La pides dentro de los 7 días naturales siguientes a la confirmación de tu pago. En OXXO y SPEI, el plazo cuenta desde que el pago llega, no desde que pediste la ficha.',
        'Viste menos del 10 % del contenido que compraste.',
        'Qué cubre. Las compras de una clase, un bloque o una materia completa, pagadas con tarjeta, OXXO o SPEI.',
        'Qué recibes. Lo que pagaste en dinero.',
        'Qué pasa con tu acceso. Se quita el acceso a lo que devolviste.',
        'Fuera de esta regla. {reembolsos}',
      ],
    },
    {
      id: 'medicion',
      title: 'Cómo medimos el 10 %',
      paragraphs: [
        'La plataforma registra cuánto ves de cada clase. Con eso calculamos qué parte de lo que compraste has visto. Puedes ver tu avance en Mis cursos.',
        'Si compraste un bloque o una materia, el 10 % se cuenta sobre todo lo que incluye, no solo sobre la clase que abriste.',
      ],
    },
    {
      id: 'pedirla',
      title: 'Cómo pedirla',
      paragraphs: [
        'Escribe {contactoSoporte} desde el correo de tu cuenta y dinos qué compraste y cuándo. Te respondemos y, si cumples la regla, hacemos la devolución.',
        'Escríbenos antes de que se acaben los 7 días. Cuenta la fecha en que nos escribes.',
      ],
    },
    {
      id: 'como-devolvemos',
      title: 'Cómo te devolvemos',
      bullets: [
        'Si pagaste con tarjeta, te devolvemos a la misma tarjeta. El tiempo en que se refleja depende de tu banco.',
        'Si pagaste en OXXO o por SPEI, te lo devolvemos por transferencia a una cuenta bancaria que nos indiques, porque ese pago no se puede regresar a la tienda.',
      ],
    },
    {
      id: 'creditos',
      title: 'Créditos y devoluciones',
      bullets: [
        'Los créditos que se iban a entregar por tu compra se cancelan si la devuelves.',
        'Si pagaste parte con créditos. {creditosDevolucion}',
      ],
    },
    {
      id: 'suscripciones',
      title: 'Suscripciones',
      bullets: [
        'Cancelas cuando quieras. Conservas la suscripción hasta que termine el periodo que ya pagaste y no se te vuelve a cobrar.',
        'Devolución de una suscripción. {suscripcionDevolucion}',
      ],
    },
    {
      id: 'aclaraciones',
      title: 'Cobros que no reconoces',
      paragraphs: [
        'Si te cobramos dos veces, o un monto distinto del que viste, o no reconoces un cobro, escribe {contactoSoporte} y lo revisamos. Escríbenos primero, antes de pedir el cargo de vuelta a tu banco, para resolverlo más rápido.',
      ],
    },
    {
      id: 'cambios',
      title: 'Cambios a esta política',
      paragraphs: ['Si la cambiamos, publicamos la versión nueva aquí con su fecha y te avisamos.'],
    },
  ],
};

const promoters: LegalDoc = {
  title: 'Acuerdo de promotores',
  version: '2026-12-08',
  updated: '8 de diciembre de 2026',
  intro: [
    'Este acuerdo es entre {nombre}, que opera Studiare, y la persona que lo firma como promotor. Lo firma cada promotor por separado y no forma parte de los términos y condiciones de los alumnos.',
    'No se firma con ningún promotor hasta que lo revisen un abogado y un contador.',
  ],
  sections: [
    {
      id: 'partes',
      title: 'Las partes',
      paragraphs: [
        'Studiare. {nombre}, persona física, con domicilio en {domicilio}.',
        'Promotor. Nombre completo ____________________. Domicilio ____________________. Correo de su cuenta de Studiare ____________________.',
      ],
    },
    {
      id: 'objeto',
      title: 'Qué es ser promotor',
      paragraphs: [
        'El promotor invita a otras personas a Studiare con su enlace personal. Cuando una persona que llegó por su enlace compra, el promotor gana una comisión en dinero, con las reglas de este acuerdo.',
      ],
    },
    {
      id: 'relacion',
      title: 'Tu relación con Studiare',
      bullets: [
        'El promotor trabaja por su cuenta. No es empleado, socio ni representante de Studiare, y no puede obligarla ni hablar en su nombre.',
        'No hay sueldo, horario ni exclusividad. El promotor paga sus propios gastos.',
        'Para ser promotor hay que tener 18 años o más y una cuenta de Studiare, y dar datos verdaderos.',
        'Studiare decide quién es promotor y puede dejar de serlo a alguien, con las consecuencias de este acuerdo.',
      ],
    },
    {
      id: 'enlace',
      title: 'El enlace y a quién cuenta',
      bullets: [
        'Cada promotor tiene un enlace personal. Cuando una persona lo abre y crea su cuenta, esa cuenta queda ligada al promotor.',
        'Una cuenta queda ligada al primer enlace con el que se creó, para siempre. Un enlace que se abre después de tener cuenta no cambia nada.',
        'Si una persona que llegó por tu enlace invita a otras, esas personas también quedan en tu cadena, y sus compras te dan la comisión indirecta. No hay un límite de niveles que se haya fijado.',
        'Si alguien de tu cadena se vuelve promotor. {cadenaPromotor}',
        'Los alumnos no ven quién es su promotor.',
      ],
    },
    {
      id: 'comisiones',
      title: 'Comisiones',
      bullets: [
        'Compra de una persona que invitaste directamente con tu enlace. Ganas el 20 % de lo que pagó.',
        'Compra de una persona invitada por un alumno de tu cadena. Ganas el 10 % de lo que pagó. Ese alumno gana sus créditos aparte y no te restan nada.',
        'Una persona que llegó por tu enlace y compró en dinero genera comisión. Lo que se pagó con créditos no genera comisión.',
        'Base de cálculo. {baseComision}',
        'Cada comisión queda disponible 8 días después del pago, cuando ya pasó el plazo de devolución.',
        'Las tasas son las de esta lista, salvo que se pacte otra por escrito con ese promotor.',
      ],
    },
    {
      id: 'devoluciones',
      title: 'Devoluciones y contracargos',
      bullets: [
        'Si la compra se devuelve dentro de los 7 días, la comisión se cancela. Todavía no estaba disponible.',
        'Si hay un contracargo después de que se te pagó la comisión, se descuenta de tu siguiente corte. Si tu saldo queda en negativo, el saldo negativo se arrastra a los cortes siguientes.',
        'Las comisiones de compras que resulten fraudulentas o hechas con cuentas falsas se cancelan.',
      ],
    },
    {
      id: 'pago',
      title: 'Cómo y cuándo se paga',
      bullets: [
        'El día 1 de cada mes se arma el corte con lo que quedó disponible al cierre del mes anterior. Un administrador lo revisa y lo cierra.',
        'Se te paga el corte por transferencia a la cuenta que nos des. El pago queda registrado en tu libro de comisiones.',
        'Impuestos y retenciones. {retenciones}',
        'El libro de comisiones solo se agrega. Nada se edita ni se borra, y tu saldo sale de sumar sus renglones. Puedes ver tus comisiones en la plataforma.',
      ],
    },
    {
      id: 'conducta',
      title: 'Cómo debes promover',
      bullets: [
        'No prometas que alguien va a aprobar una materia ni a ganar nada. Studiare no lo garantiza.',
        'No engañes sobre el precio, lo que incluye cada compra ni quién eres. No digas que Studiare es una institución oficial ni que la respalda una universidad.',
        'No mandes mensajes masivos no pedidos ni hagas publicidad engañosa.',
        'No crees cuentas falsas ni te invites a ti mismo, y no pagues ni regales nada a cambio de que alguien compre.',
        'No uses el nombre ni la marca de Studiare de otra forma que la que se te permita por escrito.',
        'Los datos personales de los alumnos son de Studiare, como responsable, y no se comparten contigo. No pidas a los alumnos que te los den para esto.',
        'No compartas ni reproduzcas el contenido de los cursos.',
      ],
    },
    {
      id: 'terminacion',
      title: 'Cuánto dura y cómo termina',
      bullets: [
        'El acuerdo no tiene fecha de fin. Cualquiera de las dos partes lo puede terminar avisando por escrito, por correo.',
        'Si incumples, Studiare puede cerrar tu enlace, retener las comisiones de las compras hechas con abuso y terminar el acuerdo.',
        'Al terminar, lo que ya estaba disponible se paga en el siguiente corte, con los descuentos de este acuerdo.',
        'Si cambiamos este acuerdo, te avisamos antes. Si no estás de acuerdo, puedes terminarlo.',
      ],
    },
    {
      id: 'datos',
      title: 'Tus datos como promotor',
      paragraphs: [
        'Guardamos tu nombre, tus datos fiscales y bancarios y el registro de tus comisiones para poder pagarte y cumplir obligaciones fiscales. Se tratan como dice el aviso de privacidad de Studiare.',
      ],
    },
    {
      id: 'ley',
      title: 'Ley aplicable',
      paragraphs: ['Este acuerdo se rige por las leyes de México.', 'Tribunales. {jurisdiccion}'],
    },
    {
      id: 'firmas',
      title: 'Firmas',
      paragraphs: [
        'Por Studiare. {nombre}. Firma ____________________. Fecha ____________________.',
        'Promotor. Nombre ____________________. Firma ____________________. Fecha ____________________.',
      ],
    },
  ],
};

/** Los documentos legales completos. El acuerdo de promotores no se muestra en la app, solo se exporta */
export const legalDocs = { privacy, terms, refunds, promoters } as const;
