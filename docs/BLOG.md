# Blog de Studiare

Este documento explica el blog para Ricardo. No hace falta saber programar.

## Qué hace

- Hay una página pública en /blog con la lista de entradas, de diez en diez, y una página por entrada en /blog/nombre-de-la-entrada.
- Se puede leer sin cuenta. Si el alumno tiene sesión, la ve con su menú normal. Si no, con el menú de visitante.
- El menú muestra "Blog" solo cuando la bandera blog está prendida. Apagada, no cambia nada y /blog lleva a la portada.
- El texto se escribe en Markdown, que es una forma sencilla de dar formato. No acepta HTML, así que nadie puede meter código raro en una entrada.
- Los textos de relleno de las pruebas llevan la palabra "prueba". No hay ninguna entrada real ni contenido médico inventado.

## Cómo publicar una entrada

1. Entra como admin o dueño al panel de cursos y abre la pestaña Blog.
2. Pulsa "Nueva entrada".
3. Escribe el título. La dirección se sugiere sola y la puedes cambiar.
4. Escribe un resumen corto, el autor y el texto. A la derecha ves cómo se va a ver.
5. "Guardar" deja un borrador que nadie más ve. "Publicar" lo hace público con la fecha de ese momento.
6. "Despublicar" lo regresa a borrador.

Notas

- Si editas una entrada ya publicada, el cambio se ve de inmediato.
- Si despublicas y vuelves a publicar, la entrada toma una fecha nueva.
- Cada guardado, publicación y despublicación queda en la bitácora del admin.

## Qué falta para que Google la lea bien

La app se arma en el navegador. Google sabe leerla, pero lo hace con más lentitud y menos confianza que una página ya armada. Hoy el blog pone título, descripción, dirección canónica, Open Graph y datos estructurados de artículo cuando se abre una entrada, pero eso ocurre en el navegador.

Lo que no existe en el proyecto y no inventé

- Páginas armadas desde el servidor, o prerender, para cada entrada.
- Un sitemap.xml que incluya las entradas. El actual lo genera la construcción y solo trae la portada.

Recomendación para una siguiente etapa. Una función de Cloudflare Pages que, para /blog/nombre, lea la entrada pública y devuelva el HTML con el título y la descripción ya escritos, más un sitemap dinámico con las entradas publicadas. Es una decisión de despliegue y la dejo para que la apruebes.

## Riesgos

- El SQL del blog no se pudo correr en una base local. Solo se verifica en las pruebas automáticas de GitHub, así que conviene mirar ese resultado antes de aplicarlo.
- Sin la migración aplicada, el editor avisa con calma que el servidor aún no tiene el blog y no se rompe.
- La dirección canónica sale del dominio con el que se abre la página. Con el dominio oficial es la correcta.
- El botón Blog aparece también en la barra inferior del teléfono. Si prefieres que solo esté en el menú largo, es un cambio de una línea.

## Qué necesita tu sí

- Aplicar la migración 20270105000001_blog.sql a la base real.
- Prender la bandera blog en la configuración del servidor. Hoy está apagada en los tres ambientes.
- Publicar la app.
