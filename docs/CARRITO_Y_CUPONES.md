# Carrito con una sola orden de pago y cupones

Estado al 10 de diciembre de 2026. Todo es del servidor. Nada se ha aplicado a la base real ni a Stripe.

## Qué se construyó

- Cupones (migración 20270102000001_coupons.sql)
  - Tablas coupons, coupon_targets y coupon_redemptions. La de usos solo se agrega, nunca se edita ni se borra
  - El admin crea un cupón con admin_create_coupon y lo edita con admin_update_coupon (todo menos el código, desde la migración 20270111000002). Un cambio solo vale para compras nuevas. Lo pagado y las compras abiertas conservan su descuento
  - admin_remove_coupon lo quita de la lista y deja de aceptarse. Conserva sus usos y su código queda ocupado
  - Un código nuevo lleva de 4 a 15 letras o números, sin guiones. Los que ya existen con guion o más largos siguen sirviendo
  - Cada alta y cada cambio queda en la bitácora del admin
  - Tipos de cupón por porcentaje o por monto fijo, con vigencia, tope total, tope por alumno y alcance (todo, ciertos productos o ciertas materias)
  - El ajuste course_cart guarda el tope de cursos por compra (10) y los mínimos, que nacen vacíos hasta que los confirmes
- Carrito (migración 20270102000002_course_cart.sql)
  - Una compra (course_checkouts) agrupa una orden hija por curso. Cada hija da su acceso, su comisión y se puede devolver sola
  - El reparto del descuento lo hace la base, al centavo. El porcentaje se aplica a cada curso que cubre. El monto fijo se reparte en proporción al precio de lista y los centavos que sobran van al curso más caro
  - El navegador solo manda qué cursos, la forma de pago, el código y el total que vio. Si el total cambió la base contesta con el total nuevo y no abre nada
  - Stripe recibe un renglón por curso con su monto ya descontado. No se usan los códigos de promoción de Stripe
  - Un solo correo de compra por carrito, con el total y el título del primer curso y cuántos más
  - El alumno ve sus compras con my_checkout_status y my_checkouts. El admin ve el uso de cada cupón con admin_list_coupons
- Edge Function create-cart-checkout y cambios en payment-webhook-stripe, course-refund y send-emails
  - El webhook atiende el pago, la ficha pendiente, el vencimiento, el reembolso de una sola hija, el reembolso total y los contracargos de una compra del carrito
  - course-refund devuelve solo el monto de la hija cuando la orden es de un carrito
- Pruebas
  - coupons_test.sql y course_cart_test.sql, registradas en supabase/tests/run.sh, y la sección G13 de function_grants_test.sql
  - Pruebas de Vitest en courseCart.test.ts y nuevas en courseRefund.test.ts y email.test.ts
  - Las pruebas SQL solo corren en GitHub. Aquí no hay Postgres

## Decisiones que conviene que revises

- Un cupón sirve una vez por alumno salvo que el admin diga otra cosa
- Un cupón se combina con créditos desde `20270204000001_coupon_with_credits.sql`. Primero va el cupón y los créditos cubren lo que queda, hasta dejar el total en 0 (docs/CREDITOS.md)
- Si el descuento de un curso choca con el mínimo por curso, la parte que no cabe se pierde y no pasa a otro curso
- Una compra pendiente con OXXO o SPEI aparta su uso del cupón hasta que vence. Si se paga después y el cupón ya se agotó, se respeta el precio que vio el alumno y el uso queda marcado como fuera del tope
- Devolver una hija no libera el uso del cupón
- Un reembolso parcial hecho a mano en el panel de Stripe sobre un carrito no quita accesos. Queda como incidente para que lo revises

## Lo que falta en la app (lo hace otra sesión)

- La pantalla del carrito, que pide el cálculo a quote_course_cart y luego llama a create-cart-checkout
- La pantalla de resultado con carrito en la dirección (/compra/resultado?carrito=), que lee my_checkout_status
- La sección de cupones del panel del admin
- La lista de compras del alumno con my_checkouts

## Pasos y permisos que necesitamos de ti

- Confirmar los mínimos del ajuste course_cart. Stripe pide un cobro mínimo en pesos y conviene poner minChargeMxn con ese valor. Si quieres un tope para OXXO va en oxxoMaxMxn
- Dar el sí para aplicar las dos migraciones a la base real, en este orden y antes de publicar las funciones
  - 20270102000001_coupons.sql
  - 20270102000002_course_cart.sql
- Dar el sí para publicar create-cart-checkout y volver a publicar payment-webhook-stripe, course-refund y send-emails. Están en el plan deploy/a2.json
- En el panel de Stripe, suscribir el webhook a refund.created y refund.updated, además de los que ya tiene. Sin ellos la devolución de una sola hija no quita su acceso
- Probar primero en modo de prueba de Stripe una compra de dos cursos con cupón, una devolución de una hija y un vencimiento de ficha OXXO
