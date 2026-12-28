import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRIVACY_NOTICE_VERSION, type LegalIdentity } from '../../config/legal';
import { legalLaneText } from '../../i18n/lanes/legal';
import { legalText, type LegalDoc } from '../../i18n/legal';
import { legalDocs } from '../../i18n/legalDocs';
import { LEGAL_MARKS, fillLegal, legalLines, legalToMarkdown } from './fillLegal';

const EMPTY: LegalIdentity = { name: null, address: null, email: null, privacyEmail: null };
const FULL: LegalIdentity = {
  name: 'Ana Pérez López',
  address: 'Calle 60 número 100, Mérida, Yucatán',
  email: 'soporte@studiare.example',
  privacyEmail: 'privacidad@studiare.example',
};
const SHOWN = ['privacy', 'terms', 'refunds'] as const;
const ALL = ['privacy', 'terms', 'refunds', 'promoters'] as const;

/** Todo lo que lee el alumno de un documento, como lo muestra la página */
const studentText = (doc: LegalDoc, identity: LegalIdentity = EMPTY) =>
  legalToMarkdown(doc, identity, 'student');
const lawyerText = (doc: LegalDoc, identity: LegalIdentity = EMPTY) =>
  legalToMarkdown(doc, identity, 'lawyer');
const section = (doc: LegalDoc, id: string) => {
  const found = doc.sections.find((item) => item.id === id);
  if (!found) throw new Error(`No existe la sección ${id}`);
  return found;
};
const everything = (doc: LegalDoc) => JSON.stringify(doc);

describe('fillLegal', () => {
  it('pone los datos del responsable donde van sus marcas, con el correo de cada cosa', () => {
    expect(
      fillLegal('{nombre} en {domicilio}. Escribe {contactoPrivacidad} o {contactoSoporte}.', FULL),
    ).toBe(
      'Ana Pérez López en Calle 60 número 100, Mérida, Yucatán. Escribe a privacidad@studiare.example o a soporte@studiare.example.',
    );
  });

  it('al alumno nunca le muestra una marca de pendiente. Lee un texto neutro y una línea sin su dato no va', () => {
    expect(fillLegal('El responsable es {nombre}.', EMPTY)).toBe(
      'El responsable es la persona que opera Studiare.',
    );
    expect(fillLegal('Escribe {contactoSoporte}.', EMPTY)).toBe(
      'Escribe al equipo de Studiare por el medio donde te dieron acceso.',
    );
    for (const line of [
      'Su domicilio es {domicilio}.',
      'Tribunales. {jurisdiccion}',
      'Fuera de la garantía. {reembolsos}',
      'WhatsApp {whatsapp}',
      'Régimen {regimenFiscal}',
      '{migrados}',
      'Base. {baseComision}',
      'Retenciones. {retenciones}',
    ]) {
      expect(fillLegal(line, EMPTY), line).toBeNull();
    }
  });

  it('al abogado le dice qué falta y quién lo pone, y nunca le esconde una línea', () => {
    expect(fillLegal('Su domicilio es {domicilio}.', EMPTY, 'lawyer')).toBe(
      'Su domicilio es [Pendiente de Ricardo. Domicilio del responsable].',
    );
    expect(fillLegal('Escribe {contactoPrivacidad}.', EMPTY, 'lawyer')).toBe(
      'Escribe a [Pendiente de Ricardo. Correo de privacidad].',
    );
    expect(fillLegal('Tribunales. {jurisdiccion}', FULL, 'lawyer')).toBe(
      'Tribunales. [Pendiente del abogado. Tribunales competentes]',
    );
    // Las marcas de G2 también dicen quién las pone
    expect(fillLegal('Régimen {regimenFiscal}', FULL, 'lawyer')).toBe(
      'Régimen [Pendiente de Ricardo. Régimen fiscal del responsable]',
    );
    expect(fillLegal('Base. {baseComision}', FULL, 'lawyer')).toMatch(
      /^Base\. \[Pendiente del contador\./,
    );
    expect(fillLegal('{migrados}', FULL, 'lawyer')).toMatch(/^\[Pendiente del abogado\./);
  });

  it('una marca que no existe se queda como está, para que se note', () => {
    expect(fillLegal('hola {desconocida}', FULL)).toBe('hola {desconocida}');
  });

  it('cada marca nueva de G2 tiene su texto para el abogado y ninguna se le muestra al alumno', () => {
    const laneMarks = Object.keys(legalLaneText.missing.lawyer);
    for (const mark of laneMarks) {
      expect(LEGAL_MARKS).toContain(mark);
      expect(
        legalLaneText.missing.student[mark as keyof typeof legalLaneText.missing.student],
      ).toBeNull();
    }
    expect(laneMarks).toHaveLength(8);
  });
});

describe('textos legales de pregrado (G2)', () => {
  it('toda marca de los textos es una que fillLegal sabe llenar', () => {
    for (const key of ALL) {
      const marks = [...everything(legalDocs[key]).matchAll(/\{(\w+)\}/g)].map(([, name]) => name);
      for (const name of marks) expect(LEGAL_MARKS, `${key} ${name}`).toContain(name);
    }
  });

  it('cada sección tiene un identificador único y contenido', () => {
    for (const key of ALL) {
      const doc = legalDocs[key];
      const ids = doc.sections.map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const item of doc.sections) {
        expect((item.paragraphs?.length ?? 0) + (item.bullets?.length ?? 0)).toBeGreaterThan(0);
      }
    }
  });

  it('sin ningún dato del responsable cada sección le sigue diciendo algo al alumno', () => {
    for (const key of SHOWN) {
      const doc = legalDocs[key];
      for (const item of doc.sections) {
        const lines = [
          ...legalLines(item.paragraphs, EMPTY, 'student'),
          ...legalLines(item.bullets, EMPTY, 'student'),
        ];
        expect(lines.length, `${doc.title}, ${item.id}`).toBeGreaterThan(0);
      }
    }
  });

  it('el alumno nunca lee una marca de pendiente ni un corchete, aunque falte todo', () => {
    const shown = [
      ...SHOWN.map((key) => studentText(legalDocs[key])),
      legalText.draftNotice,
      ...Object.values(legalText.onboarding),
      ...Object.values(legalText.links),
      ...Object.values(legalLaneText.links),
    ].join('\n');
    expect(shown).not.toContain('[');
    expect(shown).not.toContain(']');
    expect(shown).not.toMatch(/\bpendiente/i);
    expect(shown).not.toContain('{');
    expect(shown).not.toContain('@');
    expect(shown).not.toMatch(/domicilio es/);
  });

  it('el abogado ve qué falta, con quién lo pone, en cada documento', () => {
    const privacy = lawyerText(legalDocs.privacy);
    expect(privacy).toContain('[Pendiente de Ricardo. Razón social del responsable]');
    expect(privacy).toContain('[Pendiente de Ricardo. Domicilio del responsable]');
    expect(privacy).toContain('a [Pendiente de Ricardo. Correo de privacidad]');
    const terms = lawyerText(legalDocs.terms);
    expect(terms).toContain('a [Pendiente de Ricardo. Correo de soporte]');
    expect(terms).toContain('[Pendiente del abogado. Tribunales competentes]');
    expect(terms).toContain('[Pendiente del abogado. Qué reembolsos hay después de los 7 días]');
    expect(terms).toContain('[Pendiente de Ricardo. Régimen fiscal del responsable]');
    expect(terms).toContain('[Pendiente del abogado. Vigencia del acceso de quien compró antes');
    expect(terms).toContain('[Pendiente de Ricardo. Número de WhatsApp de soporte]');
    const refunds = lawyerText(legalDocs.refunds);
    expect(refunds).toContain('[Pendiente del abogado. Qué pasa con los créditos usados');
    expect(refunds).toContain('[Pendiente del abogado. Si la regla de 7 días y 10 %');
    const promoters = lawyerText(legalDocs.promoters);
    expect(promoters).toContain('[Pendiente del contador. Base de la comisión');
    expect(promoters).toContain('[Pendiente del contador. Retenciones de ISR e IVA');
    expect(promoters).toContain('[Pendiente de Ricardo. Qué pasa si alguien de la cadena');
  });

  it('el responsable sale de VITE_LEGAL_NAME y es una persona física, sin nombre escrito en el texto', () => {
    expect(JSON.stringify(legalText)).not.toMatch(/Plexus|S\. de R\.L\./i);
    for (const key of ALL) expect(everything(legalDocs[key])).not.toMatch(/Plexus|S\. de R\.L\./i);
    const identity: LegalIdentity = { ...EMPTY, name: FULL.name };
    expect(
      legalLines(section(legalDocs.privacy, 'responsable').paragraphs, identity, 'student'),
    ).toEqual([
      'El responsable de tus datos personales es Ana Pérez López. Es una persona física.',
      'Para cualquier duda sobre este aviso o sobre tus datos, escribe al equipo de Studiare por el medio donde te dieron acceso.',
    ]);
    expect(studentText(legalDocs.terms, identity)).toContain(
      'Estos términos son el acuerdo entre tú y Ana Pérez López sobre el uso de Studiare.',
    );
  });

  it('ningún texto legal lleva cifras de precio, solo plazos y porcentajes de reglas', () => {
    for (const key of ALL) {
      const text = lawyerText(legalDocs[key], FULL);
      expect(text, key).not.toMatch(/\$\s?\d/);
      expect(text, key).not.toMatch(/\d[\d,.]*\s*(pesos|MXN|USD)/i);
      expect(text, key).not.toMatch(/\bIVA incluido\b/i);
    }
    // El peso aparece solo como valor de un crédito, que es una regla
    expect(lawyerText(legalDocs.terms)).toMatch(/Un crédito vale un peso mexicano/);
  });

  it('no menciona el ENARM, la residencia ni la especialidad en lo que lee el alumno', () => {
    const shown = [
      ...SHOWN.map((key) => studentText(legalDocs[key], FULL)),
      ...Object.values(legalText.onboarding),
    ].join('\n');
    expect(shown).not.toMatch(/ENARM|residencia|especialidad|Party|Anthropic|PostHog|Sentry/i);
  });

  it('los textos que lee el alumno no usan el signo de dos puntos', () => {
    for (const key of SHOWN) expect(studentText(legalDocs[key], FULL), key).not.toContain(':');
  });

  it('la versión del aviso es la que se guarda al aceptarlo y queda después de las anteriores', () => {
    expect(legalDocs.privacy.version).toBe(PRIVACY_NOTICE_VERSION);
    expect(PRIVACY_NOTICE_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}[a-z]?$/);
    // Se comparan como texto (src/data/usecases/profile.ts). Las del ENARM y la de G2, en orden
    const known = [
      '2026-10-22b',
      '2026-10-22',
      '2026-10-21',
      '2026-10-15b',
      '2026-12-08',
      '2026-12-14',
      '2026-12-22',
      '2026-12-21',
      '2026-12-15b',
      '2026-12-15',
    ];
    expect([...known].sort()).toEqual([
      '2026-10-15b',
      '2026-10-21',
      '2026-10-22',
      '2026-10-22b',
      '2026-12-08',
      '2026-12-14',
      '2026-12-15',
      '2026-12-15b',
      '2026-12-21',
      '2026-12-22',
    ]);
    // La vigente no puede quedar antes de la última del ENARM
    expect([PRIVACY_NOTICE_VERSION, '2026-10-22b'].sort().at(-1)).toBe(PRIVACY_NOTICE_VERSION);
  });

  it('los cuatro documentos llevan su fecha y su versión', () => {
    // Los términos cambiaron el 17 de diciembre de 2026, con lo que pasa si alguien graba o comparte el contenido
    // el 21, con cuánto se puede cubrir con créditos y cuándo se entregan, y el 22, con el total en cero, quién procesa
    // cada pago y lo que Studiare paga a instructores y promotores
    expect(legalDocs.terms.version).toBe('2026-12-22');
    expect(legalDocs.terms.updated).toBe('22 de diciembre de 2026');
    expect(legalDocs.refunds.version).toBe('2026-12-08');
    expect(legalDocs.promoters.version).toBe('2026-12-08');
    // El aviso cambió el 14 de diciembre de 2026, con el registro anticipado, el 15, con el nombre completo, la
    // universidad, el perfil del instructor y la encuesta de exalumnos, y el 22, con las fechas importantes del
    // Calendario, Mercado Pago y los plazos ARCO. La devolución y los promotores siguen en G2
    expect(legalDocs.privacy.version).toBe('2026-12-22');
    expect(legalDocs.privacy.updated).toBe('22 de diciembre de 2026');
    for (const key of ['refunds', 'promoters'] as const)
      expect(legalDocs[key].updated).toBe('8 de diciembre de 2026');
  });
});

describe('las reglas del negocio dichas en los textos', () => {
  const privacy = studentText(legalDocs.privacy, FULL);
  const terms = studentText(legalDocs.terms, FULL);
  const refunds = studentText(legalDocs.refunds, FULL);
  const promoters = lawyerText(legalDocs.promoters, FULL);

  it('el aviso nombra a los seis proveedores y lo que tratan', () => {
    for (const word of ['Supabase', 'Mercado Pago', 'Stripe', 'Bunny', 'Resend', 'Cloudflare']) {
      expect(privacy).toContain(word);
    }
    expect(privacy).toMatch(/Nunca vemos ni guardamos los datos de tu tarjeta/);
    expect(privacy).toMatch(/Studiare nunca la ve/);
    // La marca de agua lleva solo el correo. Ya no hay código de la cuenta
    expect(privacy).toMatch(/pone sobre el reproductor tu correo\. Sirve/);
    expect(privacy).not.toMatch(/un código que identifica tu cuenta/);
    expect(privacy).toMatch(/Quién invitó a quién\./);
    expect(privacy).toMatch(/No ves quién es el promotor/);
    expect(privacy).toMatch(/No vendemos tus datos/);
    expect(privacy).toMatch(/18 años o más/);
    expect(privacy).toMatch(/Las facturas se hacen a mano y a solicitud/);
    expect(privacy).toContain('privacidad@studiare.example');
  });

  it('el aviso dice quién ve el nombre completo, la universidad y la fecha de nacimiento del instructor', () => {
    expect(privacy).toMatch(/Nombre completo y universidad\. Son opcionales/);
    expect(privacy).toMatch(
      /Tus instructores ven tu nombre completo solo si lo aceptas, y solo en las fechas importantes que hagas visibles/,
    );
    expect(privacy).not.toMatch(/Solo los ven tú y el equipo que administra Studiare/);
    expect(privacy).toMatch(/Los demás alumnos ven tu alias/);
    expect(privacy).toMatch(/tu disciplina, tu cédula profesional, tu universidad/);
    expect(privacy).toMatch(/menos tu fecha de nacimiento, que no se publica/);
  });

  it('el aviso dice qué fechas del Calendario ve el instructor, con qué nombre y que el alumno puede negarse', () => {
    expect(privacy).toMatch(
      /En cada una eliges si es solo para ti o visible para el instructor de la materia/,
    );
    expect(privacy).toMatch(
      /con tu nombre completo si lo aceptaste de forma expresa, o con tu alias si no lo aceptaste o no lo has dado/,
    );
    expect(privacy).toMatch(/Guardamos cuándo lo aceptaste y cuándo lo retiraste/);
    expect(privacy).toMatch(/Las que son solo para ti no se le muestran/);
    expect(privacy).toMatch(/Puedes negarte o retirarla después/);
    expect(privacy).toMatch(
      /Tu instructor\. Ve las fechas importantes de su materia que hagas visibles/,
    );
  });

  it('el aviso da los plazos de respuesta a los derechos ARCO', () => {
    expect(privacy).toMatch(/a más tardar en 20 días hábiles/);
    expect(privacy).toMatch(/dentro de los 15 días hábiles siguientes a la respuesta/);
    expect(privacy).not.toMatch(/plazo razonable/);
  });

  it('con compras la cuenta no se elimina desde la página, como frena delete_my_account (20270209000001)', () => {
    expect(privacy).toMatch(
      /Si no has comprado cursos en esta plataforma, ahí también puedes eliminar tu cuenta completa/,
    );
    expect(privacy).toMatch(
      /Si compraste un curso en esta plataforma, tu cuenta no se elimina desde la página, porque conservamos el registro de tus compras\. En ese caso escribe a privacidad@studiare\.example/,
    );
    expect(privacy).not.toMatch(/También puedes eliminar tu cuenta completa/);
    expect(privacy).not.toMatch(/pierdes el acceso a lo que compraste/);
    expect(terms).toMatch(
      /puedes dejar de usarlo y, si no has comprado cursos en esta plataforma, eliminar tu cuenta/,
    );
    expect(terms).toMatch(/Si compraste un curso aquí, tu cuenta no se elimina desde la página/);
    expect(terms).not.toMatch(/Si no estás de acuerdo, puedes eliminar tu cuenta\./);
    expect(legalText.onboarding.summary).toMatch(
      /eliminar tu cuenta si no has comprado cursos en esta plataforma/,
    );
    expect(legalText.onboarding.summary).not.toMatch(/eliminar tu cuenta cuando quieras/);
    // Sin el correo de privacidad el alumno lee el contacto neutro
    expect(studentText(legalDocs.privacy)).toMatch(
      /En ese caso escribe al equipo de Studiare por el medio donde te dieron acceso y te decimos qué pasa con tus datos/,
    );
  });

  it('la devolución de una suscripción solo la ve el abogado, como pregunta pendiente', () => {
    expect(refunds).not.toMatch(/Devolución de una suscripción/);
    expect(lawyerText(legalDocs.refunds)).toMatch(
      /Devolución de una suscripción\. \[Pendiente del abogado\. Si la regla de 7 días y 10 %/,
    );
  });

  it('el aviso cubre a los alumnos migrados y a los promotores', () => {
    expect(privacy).toMatch(/Si ya eras alumno de studiare\.mx/);
    expect(privacy).toMatch(/no se mandan a ningún otro servicio/i);
    expect(privacy).toMatch(/Si eres promotor\./);
  });

  it('los términos dicen el acceso de 12 meses, la edad, una sesión y el historial de dispositivos', () => {
    expect(terms).toMatch(/Toda compra da 12 meses de acceso/);
    expect(terms).toMatch(/Debes tener 18 años o más/);
    expect(terms).toMatch(/Solo hay una sesión activa a la vez/);
    expect(terms).toMatch(/desde cualquiera de tus dispositivos, uno a la vez/);
    expect(terms).not.toMatch(/dos dispositivos/);
    expect(terms).toMatch(/marca de agua/);
    expect(terms).toMatch(/Compartir tu cuenta/);
    expect(terms).toMatch(/Grabar, capturar, descargar/);
    expect(terms).toMatch(/clase, un bloque o una materia completa/);
    expect(terms).toMatch(/tarjeta, en efectivo en OXXO o por transferencia SPEI/);
    expect(terms).toMatch(/las facturas se hacen a mano y solo si las pides/);
  });

  it('los términos dicen qué pasa si alguien graba o comparte el contenido, sin contradecir la devolución', () => {
    expect(terms).toMatch(/Los videos llevan tu correo como marca de agua/);
    expect(terms).not.toMatch(/tu correo y un código/);
    expect(terms).toMatch(
      /oculta el video cuando detecta un atajo de teclado para capturar la pantalla/,
    );
    expect(terms).toMatch(
      /puede avisar al equipo cuando una cuenta abre casi todas las clases de un curso en poco tiempo/,
    );
    expect(terms).toMatch(
      /podemos suspender o cerrar tu cuenta y quitarte el acceso a lo que compraste/,
    );
    // No quita la devolución de la política ni la que dé la ley
    expect(terms).toMatch(
      /no te dan derecho a una devolución, salvo la que ya te corresponda por la política de devoluciones o la que la ley te reconozca/,
    );
    expect(terms).toMatch(/como Telegram, Google Drive o YouTube, que las retiren/);
    expect(terms).toMatch(/acciones legales que correspondan por derechos de autor/);
    // Ni artículos de ley ni montos
    const section = legalDocs.terms.sections.find((item) => item.id === 'copias');
    expect(section?.paragraphs?.join(' ')).not.toMatch(/art[ií]culo|\$|pesos|multa/i);
  });

  it('el aviso dice que el avance sirve para avisar al equipo de un consumo raro', () => {
    expect(privacy).toMatch(
      /Cuidar que el contenido no se grabe ni se reparta\. Con el registro de las clases que abres, la plataforma puede avisar al equipo/,
    );
    expect(legalText.onboarding.summary).toMatch(
      /Los videos llevan tu correo como marca de agua\./,
    );
    expect(legalText.onboarding.summary).not.toMatch(/un código/);
  });

  it('los términos dicen las reglas de los créditos', () => {
    expect(terms).toMatch(/Un crédito vale un peso mexicano de descuento dentro de Studiare/);
    expect(terms).toMatch(/Solo sirven para pagar cursos o suscripciones/);
    expect(terms).toMatch(/No se pueden transferir a otra persona, ni cambiar por dinero/);
    expect(terms).toMatch(/Cada crédito vence a los 12 meses/);
    // Lo que se puede cubrir lo dice el carrito, para que el texto sea cierto antes y después de subir el tope
    expect(terms).toMatch(/Tu carrito te dice qué parte de cada compra puedes cubrir con créditos/);
    expect(terms).not.toMatch(/la mitad de su precio/);
    expect(terms).toMatch(/Los créditos se te entregan cuando terminan los 7 días naturales/);
    expect(terms).toMatch(/No son dinero ni un saldo que te debamos/);
    expect(terms).toMatch(/primero se descuenta el cupón y después los créditos/);
    expect(terms).toMatch(/tu total es cero\. No pagas nada y recibes el mismo acceso/);
    expect(terms).toMatch(/regresan a tu cuenta como créditos.*nunca como dinero/);
  });

  it('los términos dicen quién procesa cada pago y que las regalías no le aplican al alumno', () => {
    expect(terms).toMatch(/Esos pagos los procesa Mercado Pago/);
    expect(terms).toMatch(/Apple Pay o Google Pay, esos pagos los procesa Stripe/);
    expect(terms).toMatch(/ya incluye los impuestos/);
    expect(terms).toMatch(/Esos pagos no te aplican a ti/);
  });

  it('los términos y la política dicen la devolución de 7 días con menos del 10 % visto', () => {
    expect(terms).toMatch(/7 días naturales desde que se confirma tu pago/);
    expect(terms).toMatch(/menos del 10 % del contenido que compraste/);
    expect(refunds).toMatch(
      /dentro de los 7 días naturales siguientes a la confirmación de tu pago/,
    );
    expect(refunds).toMatch(/Viste menos del 10 % del contenido que compraste/);
    expect(refunds).toMatch(/Cómo medimos el 10 %/);
    expect(refunds).toMatch(/transferencia a una cuenta bancaria/);
    expect(refunds).toMatch(/Los créditos que se iban a entregar por tu compra se cancelan/);
  });

  it('el acuerdo de promotores dice las comisiones, el plazo y el corte', () => {
    expect(promoters).toMatch(/Ganas el 20 % de lo que pagó/);
    expect(promoters).toMatch(/Ganas el 10 % de lo que pagó/);
    expect(promoters).toMatch(/8 días después del pago/);
    expect(promoters).toMatch(/El día 1 de cada mes se arma el corte/);
    expect(promoters).toMatch(/se descuenta de tu siguiente corte/);
    expect(promoters).toMatch(/El libro de comisiones solo se agrega/);
    expect(promoters).toMatch(/no es empleado, socio ni representante/i);
    expect(promoters).toMatch(/Borrador para revisión del abogado/);
    expect(promoters).toMatch(/hasta que lo revisen un abogado y un contador/);
  });

  it('el acuerdo de promotores no está entre los textos que muestra la app a los alumnos', () => {
    const screen = readFileSync(join(import.meta.dirname, 'LegalScreen.tsx'), 'utf8');
    expect(screen).not.toMatch(/promoters/);
  });
});

describe('Markdown para el abogado', () => {
  it('lleva el borrador, la versión y todas las secciones', () => {
    for (const key of ALL) {
      const doc = legalDocs[key];
      const markdown = legalToMarkdown(doc, EMPTY);
      expect(markdown.startsWith(`# ${doc.title}\n`)).toBe(true);
      expect(markdown).toContain(legalText.draftNotice);
      expect(markdown).toContain(legalText.version(doc.version));
      for (const item of doc.sections) expect(markdown).toContain(`## ${item.title}`);
      expect(markdown.endsWith('\n')).toBe(true);
    }
  });

  it('el borrador sigue marcado para revisión del abogado', () => {
    expect(legalText.draftNotice).toMatch(/^Borrador para revisión del abogado\./);
  });

  it('los archivos de docs/legal están al día con el texto de la app', () => {
    // Si falla, corre npm run legal:export y revisa el cambio antes de mandarlo al abogado
    const dir = join(import.meta.dirname, '..', '..', '..', 'docs', 'legal');
    const files = {
      privacy: 'aviso-de-privacidad.md',
      terms: 'terminos-y-condiciones.md',
      refunds: 'politica-de-devoluciones.md',
      promoters: 'acuerdo-de-promotores.md',
    } as const;
    for (const key of ALL) {
      expect(readFileSync(join(dir, files[key]), 'utf8'), key).toBe(
        legalToMarkdown(legalDocs[key], EMPTY),
      );
    }
  });
});
