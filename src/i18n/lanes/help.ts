// Textos de la página de Ayuda de pregrado (/ayuda). Preguntas frecuentes del producto, cada una con el camino a la
// pantalla que ya existe, y el contacto. Español de México con trato de tú, sin dos puntos y sin prometer nada que la
// app no haga. Ningún correo ni teléfono va escrito aquí. El contacto sale de la configuración (src/config/support.ts)
// y, si falta, esa línea no se muestra. Solo los importa la pantalla de Ayuda, que carga en diferido

/** A dónde lleva cada enlace de una respuesta. La pantalla resuelve la dirección, aquí solo va la clave */
export type HelpTarget =
  | 'myCourses'
  | 'purchases'
  | 'refundsPolicy'
  | 'invoices'
  | 'devices'
  | 'forgotPassword'
  | 'changePassword';

export interface HelpTopic {
  /** El ancla de la pregunta, para enlazarla desde otra pantalla */
  id: string;
  question: string;
  /** Un párrafo por frase */
  answer: readonly string[];
  links: readonly { target: HelpTarget; label: string }[];
}

const topics: readonly HelpTopic[] = [
  {
    id: 'clase',
    question: '¿Cómo veo mi clase?',
    answer: [
      'Entra a Mis cursos, abre tu curso y elige la clase. Ahí están el video, tus apuntes y, si la clase lo tiene, su cuestionario.',
      'Tu acceso se activa solo en cuanto se confirma tu pago. Si pagaste en OXXO o por transferencia, la confirmación puede tardar, y mientras tanto tu compra sale como Pendiente en Mis compras.',
    ],
    links: [
      { target: 'myCourses', label: 'Ir a Mis cursos' },
      { target: 'purchases', label: 'Ver el estado de mi compra' },
    ],
  },
  {
    id: 'otra-persona',
    question: '¿Puedo comprar un curso para otra persona?',
    answer: [
      'Sí. El acceso queda en la cuenta con la que se paga, así que entra o crea la cuenta con el correo de quien va a estudiar y paga desde ahí.',
      'La factura puede ir a nombre de quien pagó. Los datos fiscales se escriben al pedirla.',
    ],
    links: [{ target: 'invoices', label: 'Pedir factura' }],
  },
  {
    id: 'devolucion',
    question: '¿Cómo pido una devolución?',
    answer: [
      'Entra a Mis compras. En la sección Devoluciones salen tus compras que todavía se pueden devolver, cada una con su botón para pedirla. Escribes el motivo y ahí mismo ves cómo va tu solicitud.',
      'Los plazos y las condiciones están en la política de devoluciones.',
    ],
    links: [
      { target: 'purchases', label: 'Ir a Mis compras' },
      { target: 'refundsPolicy', label: 'Leer la política de devoluciones' },
    ],
  },
  {
    id: 'factura',
    question: '¿Cómo pido mi factura?',
    answer: [
      'Entra a Configuración y busca Facturas, dentro de Perfil. Eliges el pago, llenas tus datos fiscales y la factura te llega por correo.',
    ],
    links: [{ target: 'invoices', label: 'Pedir factura' }],
  },
  {
    id: 'dispositivo',
    question: 'Cambié de dispositivo, ¿qué hago?',
    answer: [
      'Entra con tu correo y tu contraseña en el dispositivo nuevo. Tu cuenta solo puede estar abierta en uno a la vez, así que al entrar en el nuevo se cierra en el anterior. Tus cursos y tus compras siguen en tu cuenta.',
      // No se promete un bloqueo por cambiar muchas veces de dispositivo. El servidor no lo aplica
      'Si es un equipo que no habías usado, te pedimos un código que llega a tu correo.',
    ],
    links: [{ target: 'devices', label: 'Ver dónde se ha abierto mi cuenta' }],
  },
  {
    id: 'contrasena',
    question: 'Olvidé mi contraseña',
    answer: [
      'En la pantalla de entrar elige Olvidé mi contraseña. Te enviamos un código a tu correo para que elijas una contraseña nueva.',
      'Si ya entraste y solo quieres cambiarla, hazlo desde tu cuenta.',
    ],
    links: [
      { target: 'forgotPassword', label: 'Recuperar mi contraseña' },
      { target: 'changePassword', label: 'Cambiar mi contraseña' },
    ],
  },
];

export const helpLaneText = {
  title: 'Ayuda',
  topicsLabel: 'Preguntas frecuentes',
  topics,
  /** Solo para quien ya entró. No dice cuántas paradas son, eso lo cuenta el recorrido */
  tour: {
    title: 'Recorrido por Studiare',
    body: 'Te enseña dónde está cada cosa. Sales cuando quieras y puedes volver a verlo desde aquí.',
    button: 'Ver el recorrido',
  },
  contact: {
    title: 'Contacto',
    intro: 'Si no encontraste lo que buscabas, escríbenos y te ayudamos.',
    email: 'Escribir por correo',
    /** La dirección a la vista, por si el enlace no abre el correo del alumno */
    emailLine: (email: string) => `Nuestro correo de ayuda es ${email}`,
    whatsapp: 'Escribir por WhatsApp',
    newTab: 'se abre en otra pestaña',
    /** El asunto del correo y el mensaje de WhatsApp ya escritos */
    mailSubject: 'Ayuda con Studiare',
    whatsappMessage: 'Hola, necesito ayuda con Studiare.',
    // Sin un contacto configurado no se inventa una dirección ni un número
    none: 'Si no encontraste lo que buscabas, pide ayuda al equipo de Studiare por el medio donde te dieron acceso.',
  },
} as const;
