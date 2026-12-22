# Textos legales

Borradores del aviso de privacidad, los términos y condiciones, la política de devoluciones y el acuerdo de promotores de Studiare pregrado (G2, con una persona física como responsable), para que los revise el abogado de Ricardo antes de abrir a alumnos de pago (respuesta 44). Siguen marcados como borrador para revisión del abogado, en la app y aquí. La marca se quita solo cuando Ricardo diga que el abogado los aprobó (0.1 del plan del cambio).

## Qué hay aquí

- ESTRUCTURA_LEGAL_FISCAL.md explica cómo cobrar, pagar, facturar y cuidar los datos, con sus artículos de ley
- CONTRATO_INSTRUCTOR.md y CONTRATO_PROMOTOR.md son las plantillas para firmar. Las copias llenas no se suben al repositorio
- REVISION_CALENDARIO_Y_REGALIA.md dice con qué condiciones se prenden el calendario y la regalía
- politica-de-devoluciones.md es la política de devoluciones, que se lee en la ruta /devoluciones
- acuerdo-de-promotores.md es el borrador del acuerdo que firma cada promotor. No se muestra en la app
- CAMBIOS-G2.md es la lista de lo que cambió en G2, con la decisión pendiente sobre la versión del aviso y lo que los textos dan por hecho
- PREGUNTAS-ABOGADO-Y-CONTADOR.md son las preguntas concretas para el abogado y el contador
- enarm-en-pausa/ guarda el aviso y los términos de antes de G2 (audiencia ENARM). Ya no se exportan
- aviso-de-privacidad.md es el aviso que ve el alumno en la página de Privacidad y al crear su cuenta
- terminos-y-condiciones.md son los términos y condiciones, que se leen en la página de Términos
- CAMBIOS-B16.md es la lista de lo que cambió en B16, con el porqué y las preguntas para el abogado y para Ricardo
- CAMBIOS-B15.md es la lista de lo que cambió en B15 (Medición de uso, PostHog, Sentry y recordatorios por correo), con sus preguntas
- CAMBIOS-B17.md es la lista de lo que cambió en B17 (Cloudflare, GitHub como quien aloja la página y el componente de Stripe de Apple Pay y Google Pay), con la decisión sobre la versión del aviso y sus preguntas
- CAMBIOS-B18.md es la lista de lo que cambió en B18 (la encuesta de los primeros días, con lo que se guarda, quién la ve y cómo se borra), con la decisión sobre la versión del aviso y sus preguntas

Los de arriba (aviso, términos, devoluciones y promotores) son el mismo texto que muestra la app. Las CAMBIOS de B15 a B18 hablan del texto del ENARM de antes. Se generan con npm run legal:export a partir de src/i18n/legalDocs.ts, y una prueba falla si estos archivos se quedan atrás del texto de la app.

La única diferencia es lo que falta. Aquí cada dato que falta va entre corchetes, con quién lo pone, por ejemplo [Pendiente de Ricardo. Domicilio del responsable] o [Pendiente del abogado. Tribunales competentes]. El alumno nunca ve esas marcas. En la app lee un texto neutro, como la persona que opera Studiare o al equipo de Studiare por el medio donde te dieron acceso, y una línea que sin su dato no dice nada, como la del domicilio o la de los tribunales, no se le muestra. Una prueba lo revisa.

## Qué le debes pedir al abogado

Las preguntas de G2, para el abogado y para el contador, están en PREGUNTAS-ABOGADO-Y-CONTADOR.md. Las de CAMBIOS-B16.md hablan del texto del ENARM de antes. Lo principal de B16 que sigue valiendo

1. Que revise los dos textos contra la ley mexicana de protección de datos personales en posesión de particulares vigente y contra la regulación de consumo que aplique a una suscripción digital con cobro automático
2. Que defina qué reembolsos hay después de la garantía de 7 días y los tribunales competentes, que hoy están marcados como pendientes
3. Que confirme cómo se presentan los proveedores que reciben datos, varios de ellos fuera de México
4. Que revise las condiciones del precio Fundador, la prueba gratis y la garantía

## Cómo poner los datos del responsable

Son públicos por diseño, porque la ley obliga a decirlos. En GitHub, en Settings, Secrets and variables, Actions, pestaña Variables, crea estas cuatro. Viven solo en GitHub. Con B17 la página se publica en Cloudflare con carga directa desde GitHub Actions, que construye la página con las variables de GitHub, así que no se repiten en Cloudflare.

- VITE_LEGAL_NAME con el nombre completo de la persona física responsable, como está en su constancia fiscal. No pongas el nombre de una empresa, porque el aviso y los términos dicen que el responsable es una persona física
- VITE_LEGAL_ADDRESS con el domicilio
- VITE_PRIVACY_EMAIL con el correo de privacidad, que atiende las solicitudes de acceso, rectificación, cancelación y oposición. Si falta, el aviso usa el de soporte
- VITE_SUPPORT_EMAIL con el correo de soporte. Es la misma variable que ya usa el aviso de ayuda, y la usan los términos para la garantía y las aclaraciones

Vuelve a publicar la página, con Run workflow en el flujo pages mientras la demo siga en GitHub Pages y en el flujo cloudflare después. Mientras alguna falte, la app no inventa nada y el alumno lee el texto neutro.

Para mandarle al abogado los textos con los datos ya puestos, corre el comando con las variables, por ejemplo VITE_LEGAL_NAME="Nombre completo del responsable" npm run legal:export. Los archivos llenos no se suben al repositorio, porque la prueba compara contra la versión con los datos pendientes. Después de mandarlos, corre npm run legal:export sin variables para dejarlos como estaban.

## Cuando el texto cambie

Cambia el texto en src/i18n/legalDocs.ts y sube PRIVACY_NOTICE_VERSION en src/config/legal.ts. Esa versión es la que se guarda cuando el alumno acepta el aviso, y se compara como texto, así que la nueva tiene que quedar después de la anterior al ordenarlas. Quien aceptó una versión anterior ve el aviso de que cambió. Corre npm run legal:export y manda la nueva versión al abogado.
