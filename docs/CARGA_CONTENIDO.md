# Carga real del contenido de M1

Convierte el catálogo de la corrida en seco (8.2 del plan de pregrado) en el SQL de UNA materia. La herramienta no se conecta a nada. Lee el JSON, valida y escribe un archivo `.sql` fuera del repo que corre el dueño con su token.

## Comando

```
npm run content:legacy:load -- <catalogo-m1.json> <subject:llave> <salida.sql> [--ensayo] [--extras <json>]
```

- `catalogo-m1.json` sale de `npm run legacy:seco` y vive fuera del repo
- `subject:llave` es la materia, por ejemplo `subject:bioquimica`
- `salida.sql` debe estar fuera del repo
- `--ensayo` recorta a un bloque, dos clases, un cuestionario y una pregunta de cada tipo, y termina en `rollback`
- `--extras` es un JSON, también fuera del repo, que ubica clases pendientes (`held`) en un bloque de la materia, con título opcional

```
{ "subject:x": { "lesson:c1": { "block": "block:x/y", "title": "Título opcional" } } }
```

## Qué hace

- Lo que venía en draft se publica y lo escondido se queda escondido
- Una clase sin ningún recurso cargable entra escondida
- Solo entran videos con id de YouTube de 11 caracteres. Un PDF o una imagen cuyo original falta no entra y se reporta
- Ids de opción a, b, c. Verdadero o falso va a `["true"]` o `["false"]`. Completar lleva sus respuestas aceptadas o `null`
- Un producto visible a 12 meses para la materia, cada bloque publicado y cada clase publicada. Sin precios, los pone el admin
- Todo con `legacy_key` y `on conflict do nothing`, así que se puede repetir
- Antes de escribir revisa lo que rechazarían los checks de las tablas, incluida `quiz_question_valid`. Si algo falla no escribe el archivo y dice la llave y el motivo
- El documento va dentro del SQL con dollar quoting, con una etiqueta que no aparece en el contenido
- El resumen imprime conteos y motivos, nunca el contenido de las preguntas

## Archivos que quedan fuera del repo

- `catalogo-m1.json` y el resto de la salida de la corrida en seco
- El archivo de extras
- El `.sql` generado

## Orden

1. Ensayo con `--ensayo`. Revisar el resumen y correr el SQL, que termina en rollback
2. Revisar los conteos, lo que no entra y los extras
3. Carga sin `--ensayo`, con el sí expreso de Ricardo para tocar la base real
