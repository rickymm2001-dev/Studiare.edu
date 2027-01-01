// Textos del carril Legal. Textos de persona física (bloque G2). Viven aquí los textos de interfaz que G2
// agrega, para no tocar es-MX.ts. Español de México con trato de tú. El aviso de privacidad, los términos,
// la política de devoluciones y el acuerdo de promotores completos están en src/i18n/legalDocs.ts

/** Marcas nuevas de G2. Hoy ninguna tiene valor configurado, así que el alumno no las ve y el abogado lee qué falta */
export const legalLaneText = {
  /** Título de la página de la política de devoluciones. La pantalla vive en src/app/routes/legal.ts */
  refunds: {
    title: 'Política de devoluciones',
  },
  links: {
    refunds: 'Política de devoluciones',
  },
  /** Las pestañas de los tres textos. En el teléfono solo cabe la palabra corta y el nombre completo lo lee el lector */
  tabs: {
    privacy: 'Privacidad',
    terms: 'Términos',
    refunds: 'Devoluciones',
  },
  backToTop: 'Volver arriba',
  /** La descripción que lee un buscador en cada página legal. Lleva el nombre de la marca de la construcción */
  seo: {
    privacy: (brand: string) =>
      `Aviso de privacidad de ${brand}. Qué datos personales se tratan, con qué fines y cómo ejercer tus derechos sobre ellos.`,
    terms: (brand: string) =>
      `Términos y condiciones de ${brand}. Las reglas de uso de la plataforma, de la cuenta y de las compras.`,
    refunds: (brand: string) =>
      `Política de devoluciones de ${brand}. Cuándo procede una devolución y cómo pedirla.`,
  },
  /**
   * Lo que se escribe donde falta un dato de las marcas de G2. El alumno nunca ve una marca entre corchetes.
   * Lee un texto neutro y, si la línea no dice nada sin el dato (null), no la ve. El abogado ve qué falta y
   * quién lo pone
   */
  missing: {
    student: {
      whatsapp: null,
      regimenFiscal: null,
      creditosDevolucion: null,
      suscripcionDevolucion: null,
      migrados: null,
      baseComision: null,
      retenciones: null,
      cadenaPromotor: null,
    },
    lawyer: {
      whatsapp: 'al [Pendiente de Ricardo. Número de WhatsApp de soporte]',
      regimenFiscal: '[Pendiente de Ricardo. Régimen fiscal del responsable]',
      creditosDevolucion:
        '[Pendiente del abogado. Qué pasa con los créditos usados en una compra que se devuelve]',
      suscripcionDevolucion:
        '[Pendiente del abogado. Si la regla de 7 días y 10 % aplica a las suscripciones y cómo se mide]',
      migrados: '[Pendiente del abogado. Vigencia del acceso de quien compró antes en studiare.mx]',
      baseComision:
        '[Pendiente del contador. Base de la comisión, si incluye el IVA y si se calcula sobre lo cobrado en dinero]',
      retenciones:
        '[Pendiente del contador. Retenciones de ISR e IVA al pagar comisiones y si el promotor debe facturar]',
      cadenaPromotor:
        '[Pendiente de Ricardo. Qué pasa si alguien de la cadena de un promotor se vuelve promotor (pendiente 13 del plan)]',
    },
  },
} as const;
