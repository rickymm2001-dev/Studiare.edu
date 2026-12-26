# Migración de alumnos y compras (M2)

Pasa a los alumnos de studiare.mx y sus compras a Studiare pregrado. Los datos reales viven fuera del repo y nunca viajan al modelo de IA ni al chat. El script vive en `scripts/migration/` y corre en la máquina de Ricardo.

## Qué hace y qué no hace

- Lee la lista de alumnos y el historial de inscripciones del panel viejo
- Valida correos, cursos y alumnos, y dice cuántas cuentas y accesos crearía, sin escribir nada
- La carga real crea cada cuenta sin contraseña y sus accesos por 12 meses desde el 11 de enero de 2027, con origen migración
- Cada cuenta que carga, con compras o sin ellas, queda como llegó sola por la migración (mark_arrived_alone con la razón migration) antes de sus accesos. Así ningún enlace de promotor la alcanza y Administración no la cuenta como alumno nuevo en Inicio. Una cuenta que ya tenía su atribución no cambia. Las cuentas sin confirmar o borradas no se marcan, igual que no reciben accesos. Si la marca falla, esa cuenta queda en fallos con el paso attribution, sin accesos en esa corrida, y se repite la carga
- No envía correos. El correo con el enlace para crear contraseña es el bloque M3 y su compuerta propia
- La pantalla solo muestra conteos y números de renglón. Los correos solo aparecen en `plan-carga.json`, dentro de la carpeta de salida

## 1. Exportar del panel viejo

Entre el 4 y el 8 de enero Ricardo exporta dos archivos. CSV o JSON, con los encabezados que traiga el panel.

- Alumnos. Menú Usuarios, tabla de estudiantes. Necesita al menos el correo. El identificador viejo sirve para ligar las inscripciones, y si no hay, se ligan por correo
- Inscripciones. Menú Inscripciones, historial. Necesita el alumno (identificador o correo) y el curso (identificador o título). La fecha es opcional y solo informa

Los archivos se guardan en una carpeta fuera del repo, por ejemplo `Documents\studiare-migracion\entrada`. El script se niega a leer o escribir dentro del repo.

## 2. Preparar el mapeo de cursos y el mapeo de columnas

Una sola vez, con los archivos que dejó M1 en `Studiare-legacy\salida-m1`.

```
npm run migration:students -- indice --catalogo <salida-m1\catalogo-m1.json> --mapeo <salida-m1\mapeo-cursos.json> --salida <carpeta>
npm run migration:students -- columnas --salida <carpeta>
```

- `indice-cursos.json` dice qué da comprar cada curso viejo. Un curso de una o dos lecciones da su clase. Un curso de tres lecciones o más que es el único de su bloque da el bloque. Si comparte bloque con otros cursos se dan sus clases, porque abrir el bloque regalaría los otros cursos. Lo que M1 dejó pendiente no da acceso y se reporta aparte
- Si Paco decide un dudoso y M1 vuelve a correr, se vuelve a armar el índice y se repite el en seco
- `mapeo-columnas.json` lista los nombres de columna que se aceptan para cada campo. Si el export trae otro encabezado, se agrega a la lista del campo y no se toca el código. Si falta una columna, el script se detiene y dice qué encabezados vio

## 3. Ensayo con datos sintéticos

```
npm run migration:students:synthetic -- --indice <carpeta>\indice-cursos.json --salida <carpeta>
npm run migration:students:dry -- --alumnos <carpeta>\alumnos-sinteticos.csv --inscripciones <carpeta>\inscripciones-sinteticas.csv --indice <carpeta>\indice-cursos.json --salida <carpeta>
```

El archivo sintético trae 236 alumnos y 2114 inscripciones inventadas, con correos de example.com y casos sucios a propósito.

## 4. En seco con el archivo real

```
npm run migration:students:dry -- --alumnos <alumnos> --inscripciones <inscripciones> --indice <indice-cursos.json> --columnas <mapeo-columnas.json> --salida <carpeta>
```

Se revisa en `reporte-alumnos.md`

- Que alumnos leídos sea igual a aceptados más rechazados, y que inscripciones leídas sea igual a accesos más duplicadas más rechazadas más pendientes. Si no cuadra, el script termina con error
- Los alumnos aceptados deben ser los 236 menos los rechazados. Cada rechazo trae su renglón y su motivo. Se corrigen en el archivo y se repite
- Los cursos pendientes, con cuántas inscripciones tienen. Son compras de alumnos que todavía no dan acceso hasta que Paco decida
- Los bloques compartidos dados por clases
- Los accesos por curso, para cuadrar contra el panel viejo
- Los correos con caracteres fuera de ASCII (acentos, eñes) se rechazan como correo_no_ascii. Se corrigen en el archivo
- Una inscripción con identificador y correo se rechaza como alumno_en_conflicto si el correo no es el del dueño de ese identificador
- Si faltan columnas, la pantalla solo dice cuántas columnas vio y qué campo falta. Los encabezados leídos quedan en detalle-error.txt, en la carpeta de salida
- La opción --inicio pide fecha y hora con zona, por ejemplo 2027-01-11T00:00:00-06:00. Sin zona termina con error. Se guarda en UTC
- La opción --fixture solo vale en seco y sirve para las pruebas del repo. Con datos reales, archivos y carpeta de salida van fuera de cualquier repositorio de git, y las rutas se resuelven con sus enlaces

Opcional, contra el servidor. Solo lee. Pide `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en el entorno, que pone Ricardo.

```
npm run migration:students -- seco-servidor <mismos argumentos>
```

Dice cuántas cuentas ya existen y si falta alguna llave del catálogo (`legacy_key`). También cuenta aparte las cuentas existentes sin correo confirmado y las borradas, que la carga no toca, y revisa que cada bloque que se da por comprar un curso solo tenga en el servidor clases de ese curso. Si faltan llaves o algún bloque trae clases de otros cursos, la carga se niega.

## 5. Carga real

Requiere el sí expreso de Ricardo en ese momento, porque cambia la base de datos real. Antes

- Aplicar la migración `20261220000001_student_import.sql`
- Que el catálogo de M1 ya esté cargado en el servidor, con sus `legacy_key`
- Un en seco sin diferencias, con la huella del plan anotada

```
$env:STUDIARE_CARGA_ALUMNOS = "SI"
npm run migration:students -- cargar <mismos argumentos del en seco> --carga-real --huella-plan <huella> --acepto-pendientes <n>
```

- Si el plan tiene inscripciones pendientes (cursos todavía sin ubicar), la carga exige `--acepto-pendientes` con el número exacto que dice el reporte. Sin él, o con otro número, no carga
- Una cuenta que ya existe sin correo confirmado, o borrada, no recibe accesos. Se informa por posición de la cuenta en el plan, sin correo, y la corrida termina con código 1 para que se resuelva a mano
- La carga se revisa sola. Si el servidor devuelve menos estados que llaves pedidas es un fallo, y al final se compara lo hecho contra los conteos del plan. Si no cuadra, el código de salida es 1

- La huella sale del en seco. Si el archivo cambió desde que se revisó, no coincide y no se carga
- La clave de servicio la pone Ricardo en su propia terminal. Ninguna sesión de IA la lee
- Es idempotente. Si se corta, se vuelve a correr el mismo comando. Las cuentas que ya existen se saltan y los accesos de migración no se repiten, ni siquiera uno que el admin haya quitado después
- Al terminar, `reporte-carga.md` dice cuentas creadas, accesos nuevos y fallos. Los conteos deben ser iguales a los del en seco

Después sigue M3, con su compuerta, para el correo de creación de contraseña.
