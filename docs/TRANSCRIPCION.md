# Transcripción de clase

Resumen para Ricardo. Qué hace, qué falta, qué se decidió y qué necesita tu sí.

## Qué hace hoy

- Todo vive detrás de la bandera lessonTranscript, apagada en los tres entornos. Con la bandera apagada nada cambia para nadie
- El alumno con acceso a la clase ve una pestaña nueva, Transcripción, junto a Temario, Apuntes y Tarjetas. En el teléfono va al final de las pestañas de abajo del video
- Cada frase sale con su minuto. Tocar el minuto o la frase lleva el video a ese punto
- La frase que suena se resalta sola y la lista la sigue, salvo que el alumno se haya ido a leer otra parte. Entonces aparece el botón Ir a lo que suena
- Hay buscador dentro de la transcripción, sin importar acentos
- Al tocar una frase salen dos botones, A tarjeta y A apuntes. También funciona seleccionando solo un pedazo del texto
- A apuntes agrega el texto tal cual al apunte de la clase, con su minuto
- A tarjeta abre una tarjeta con el texto como respuesta. El alumno escribe la pregunta, o la cambia a tarjeta de hueco. Se guarda con su minuto
- Mandar a tarjeta o a apuntes pide las herramientas de estudio, igual que el resto del panel. Leer y saltar no las pide
- Si la transcripción no está corregida, el alumno ve el aviso «Transcripción automática sin corregir»
- Si la clase no tiene transcripción publicada, dice «Esta clase todavía no tiene transcripción»
- El instructor, y el admin, tienen un apartado Transcripción en el editor de cada clase
- Ahí sube el archivo de subtítulos (VTT o SRT, los que exportan YouTube y casi cualquier programa de video) o pega el texto
- Revisa cada frase con su minuto, corrige, agrega o quita frases, guarda el borrador y publica o regresa a borrador
- Si algo no vale, la pantalla explica qué frase y qué corregir. La base vuelve a revisar todo antes de guardar

## Cómo se protege

- El texto solo sale de una función del servidor que revisa sesión, dispositivo activo y acceso vigente, con la misma regla que el video
- La clase de muestra gratis también la deja leer, igual que su video
- Una clase en borrador, o una transcripción sin publicar, no la ve ningún alumno
- Sin acceso el navegador no recibe ni una frase, solo el motivo
- El instructor solo edita las clases de sus materias. El admin puede editar cualquiera y queda anotado en la bitácora
- Ninguna parte llama a una IA

## Qué falta

- **Voz a texto automática.** Hoy nadie convierte el audio en texto. El instructor tiene que subir el archivo o pegar el texto
- La opción que recomiendo es la transcripción automática de Bunny Stream, porque los videos ya viven ahí y no hay que mandarlos a otro lado
- Para eso hace falta activar los subtítulos automáticos en la biblioteca de Bunny, en español, y guardar la llave de la API de Bunny como secreto del servidor. La pones tú, nunca va en el código
- Después se agrega una función del servidor que baje el VTT que genera Bunny y lo guarde como transcripción automática sin corregir, para que el instructor la revise
- Otras opciones son Deepgram, AssemblyAI o Google Speech to Text. Cada una pide su propia cuenta y que el audio salga hacia ella
- **La IA que redacta la tarjeta desde la frase.** Sería solo para Max y Ultra y queda para después. Hoy el alumno escribe la pregunta
- **Varias partes del video.** Cada parte tiene su propia transcripción y la pestaña muestra la de la parte que está sonando

## Decisiones que tomé

- Subir un archivo nuevo reemplaza la transcripción de esa parte y la deja en borrador y sin corregir, para que nadie publique sin revisar
- Guardar correcciones la marca como corregida y conserva si ya estaba publicada. Así el aviso de sin corregir se quita al revisarla
- No hay botón para borrar. Basta con regresarla a borrador
- Límite de 4,000 frases por parte y 500 letras por frase. El texto va sin formato
- La pestaña se carga aparte, solo al abrirla, para no hacer más lenta la primera carga de la app
- Si la base todavía no tiene la migración, la pestaña dice que no hay transcripción y el editor dice que no está activa en el servidor

## Qué necesita tu sí

- Aplicar la migración 20270106000001_lesson_transcripts a la base real
- Prender la bandera lessonTranscript cuando quieras verla en vista previa y luego en producción
- Elegir el servicio de voz a texto, crear su cuenta o activar la función en Bunny y guardar su llave como secreto
- Decidir si la IA que redacta tarjetas desde la transcripción entra a Max y Ultra y cuándo

## Qué no se probó

- Las pruebas de la base (supabase/tests/lesson_transcripts_test.sql) no se corrieron porque no hay Postgres local en esta máquina. El SQL se revisó a mano
- Las pruebas de punta a punta (tests/e2e/pregrado/transcript.spec.ts) quedaron escritas pero no se corrieron
