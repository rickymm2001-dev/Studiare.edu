# Simulador de parcial

Documento corto para Ricardo. Explica qué hace el simulador, qué cuida el servidor, qué riesgos quedan y qué necesita tu sí.

## Qué hace

- El alumno con un curso (bloque) activo arma un simulador con las preguntas que el instructor ya publicó en los cuestionarios de cada clase de ese bloque. No usa IA
- Elige cuántas preguntas, 10, 20, 40 o todas las que haya, con un tope de 60
- Tiene un tiempo fijo por pregunta, 75 segundos por omisión. El reloj está a la vista y al acabarse el tiempo se entrega solo
- Puede ir a cualquier pregunta, marcar las que quiere revisar y entregar antes, con una confirmación que dice cuántas le faltan
- No ve si acertó hasta entregar
- Al entregar ve cuántas acertó y su porcentaje en ese intento, el desglose por clase y cada pregunta con la respuesta correcta y la explicación
- Con un botón puede mandar sus fallas a tarjetas. Cada falla queda en el mazo de su clase, igual que las fallas del cuestionario de la clase, y se puede deshacer
- Ve un historial corto de sus intentos en ese curso, con fecha, número de preguntas y aciertos
- Nunca muestra una calificación estimada ni una probabilidad de aprobar. Solo lo que pasó en el intento
- Se entra desde la pestaña Simulador de Estudio y desde el botón Simular un parcial de cada curso en Mis cursos

## Reglas del servidor

- La respuesta correcta y la explicación nunca llegan al navegador antes de entregar, ni sin acceso vigente
- Para simular un curso hay que tener acceso vigente a todas sus clases publicadas. Una clase suelta no basta
- Solo entran preguntas de cuestionarios publicados de clases publicadas. Las preguntas abiertas, que califica una persona, no entran
- Las preguntas se reparten entre las clases del curso y luego se revuelven
- El servidor califica. Entregar dos veces devuelve el mismo resultado y no cambia nada
- Hay una tolerancia de 30 segundos después del límite por si la red tarda
- Si el alumno cierra la pantalla y se acaba el tiempo, el intento queda vencido, sin respuestas y con cero aciertos, porque el servidor no guarda nada a medias. Se cierra solo la siguiente vez que abre el simulador o entrega. Elegí esto por ser lo más simple y seguro
- Si vuelve antes de que se acabe el tiempo, retoma el mismo intento. Lo contestado se guarda solo en su navegador
- Intentos y resultados solo se agregan, nunca se editan ni se borran. Cada alumno solo lee los suyos
- Hay un tope de 40 simuladores por día por alumno
- Los 75 segundos, el tope de 60 y los 30 de tolerancia viven en el ajuste partial_exam de la base y se cambian sin tocar código

## Riesgos abiertos

- Las pruebas de la base solo se pudieron revisar a mano. Corren en GitHub al subir la rama
- Si un bloque tiene pocas preguntas publicadas, el simulador sale corto. La pantalla lo dice claro
- Lo contestado a medias se pierde si el alumno cambia de navegador antes de entregar. El tiempo sigue corriendo
- Si la migración no está aplicada y alguien prende la bandera, la pantalla dice que el simulador todavía no está listo y no se rompe
- No hay vista del instructor con los resultados de sus alumnos. Queda como idea para después

## Qué necesita tu sí

- Aplicar la migración 20270104000001_partial_exam.sql a la base real
- Prender la bandera partialExam, primero en demo y luego en producción
