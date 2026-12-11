# Tarjetas desde tus archivos

Resumen para Ricardo. Lo acordado fue «El alumno sube PDF, Word, presentaciones o texto y salen tarjetas. Fotos de libreta después de abrir». Esto es lo que ya quedó construido en la rama p-replanteo, apagado, y lo que falta.

## Qué hace

- El alumno entra a Estudio y ve una pestaña nueva, Desde archivos
- Sube un PDF, un Word (.docx), una presentación de PowerPoint (.pptx), un texto (.txt) o un Markdown (.md), o pega un texto
- El archivo se lee en su navegador y no se sube a ningún lado
- La app lo parte en pasajes cortos y a cada uno le pone su origen, por ejemplo Página 4, Diapositiva 7 o Párrafos 3 a 5
- Camino sin IA, para todos los que tienen las herramientas abiertas
  - Selecciona una frase dentro de un pasaje y pulsa Hacer tarjeta
  - La frase queda como cita de la tarjeta y la app revisa que esté tal cual en el pasaje
  - Escribe frente y reverso y la guarda
- Camino con IA, solo para Max y Ultra
  - Marca los pasajes que quiere y pulsa Proponer tarjetas
  - A la IA solo viaja el texto de esos pasajes, ya sin datos personales, y un ID seudónimo, nunca nombre ni correo
  - Cada propuesta llega en borrador, con la frase literal que la respalda y la etiqueta «Generada por IA, no validada»
  - Lo que no pasa el revisor de cita literal nunca se le muestra
  - El alumno aprueba, edita o descarta cada tarjeta, una por una o todas las pendientes
- Quien no tiene Max ni Ultra ve el camino con IA con candado y el botón Ver planes, y el camino a mano sigue abierto
- Si la IA no está disponible (sin llave, función sin publicar o tope del día alcanzado) lo dice con calma y el camino a mano sigue igual
- Mientras no haya llave, la IA corre en modo simulado y se ve la etiqueta «IA simulada»

## En qué mazo caen

- En un mazo propio con el nombre del archivo, por ejemplo Bioquímica tema 3
- El alumno puede cambiar el nombre antes de guardar
- Si ya tiene un mazo propio con ese nombre, las tarjetas se juntan ahí, así elegir un mazo que ya existe es escribir su nombre
- Recomendación, dejarlo así. Es lo más simple y coincide con cómo ya funcionan los mazos propios

## Topes

- Hasta 25 MB por archivo
- Hasta 200 páginas de PDF y 200 diapositivas
- Se conserva hasta 300 mil letras de texto, y si el archivo era más largo se avisa
- Hasta 12 pasajes por propuesta de la IA
- La cuota diaria de propuestas con IA es la misma de los planes de pago de siempre
- Los formatos de Office de antes (.doc y .ppt) y los PDF escaneados se rechazan con un mensaje que dice qué hacer

## Qué reutiliza

- El flujo de tarjetas con IA desde un texto o PDF que ya existía en Mazos (D-085, opción B), con su filtro de datos personales, su revisor de cita literal, su bitácora de costo, su borrador y su señal de controversia
- El lector de PDF que ya existía, ahora con el número de cada página
- El lector seguro de zip del importador de Anki, para abrir Word y PowerPoint sin librerías nuevas
- Las piezas de los mazos propios para guardar las tarjetas a mano
- El candado de las herramientas, el mismo de Repasar, y el alcance ai que ya dan Max y Ultra
- La bandera nueva fileCards, solo de pregrado y apagada en los tres ambientes, igual que el simulador y el blog

## Decisiones tomadas

- La pestaña vive en Estudio junto al Simulador y abre con un curso activo, igual que Repasar
- Los párrafos cortos se juntan en pasajes de unas 400 a 1,200 letras, para no dar cientos de pasajes de un renglón
- La tarjeta hecha a mano queda como tarjeta del alumno, en borrador, con su cita y su fuente
- La cuota diaria de la IA para Max y Ultra se cuenta en el navegador como la de un plan de pago, mientras el servidor no tenga la suya

## Lo que pide tu sí

- Prender la bandera fileCards cuando quieras verlo en la vista previa
- Un cambio en el servidor antes de abrir la IA a alumnos reales. Hoy la función de IA solo deja pasar a quien tiene un plan del ENARM pagado, y no mira el alcance ai de Max y Ultra
  - Recomendación, que ai_whoami cuente como pagado también a quien tiene has_ai_access, en una migración pequeña
  - No la escribí porque toca la base y la función de IA, y eso pide tu sí
  - Mientras tanto, un alumno de Max o Ultra vería el aviso de que la IA no está disponible y seguiría con el camino a mano
- Poner la llave ENARM_ANTHROPIC_KEY en el servidor, que solo tú pones, para pasar del modo simulado a la IA real

## Qué falta

- Fotos de libreta, después de abrir, porque piden reconocer letra escrita a mano
- PDF escaneados, por la misma razón
- El simulador con IA en tres niveles de dificultad a partir de la clase y de los archivos del alumno, que va aparte
- La auditoría con usuarios simulados de esta pantalla, al cierre de la tanda
- Correr la prueba de punta a punta (tests/e2e/pregrado/fileCards.spec.ts), que quedó escrita y sin correr porque otra sesión usaba Playwright
