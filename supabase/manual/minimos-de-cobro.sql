-- Los mínimos y el tope de cobro del carrito (hallazgo M1). Hoy están vacíos en platform_settings, clave course_cart, así
-- que un cupón o los créditos podrían dejar un total que la pasarela rechaza cuando el alumno ya va a pagar.
--
-- NO se ha aplicado a la base real. Se pega completo en SQL Editor cuando Ricardo dé su sí. Solo llena lo que está vacío,
-- así que no pisa un valor puesto a mano y se puede correr dos veces. No cambia ningún precio de product_prices.
--
-- minChargeMxn 10   el cobro más chico que aceptan OXXO, tarjeta y SPEI en Mercado Pago, y Stripe en pesos
-- minLineMxn 1      ningún curso de una compra queda en centavos después del descuento
-- oxxoMaxMxn 10000  el tope de OXXO por pago en Mercado Pago. Mercado Pago aplica el suyo en su página. Aquí solo cuenta
--                   si se vuelve a ofrecer el OXXO de Stripe
--
-- Para deshacerlo, corre el bloque del final

update public.platform_settings s
   set value = s.value
     || case when s.value ->> 'minChargeMxn' is null then '{"minChargeMxn": 10}'::jsonb else '{}'::jsonb end
     || case when s.value ->> 'minLineMxn' is null then '{"minLineMxn": 1}'::jsonb else '{}'::jsonb end
     || case when s.value ->> 'oxxoMaxMxn' is null then '{"oxxoMaxMxn": 10000}'::jsonb else '{}'::jsonb end
 where s.key = 'course_cart';

-- Debe salir una fila con los tres valores. Si no sale ninguna fila, no se cambió nada
select value from public.platform_settings where key = 'course_cart';

-- Deshacer. Si ya se corrió creditos-hasta-el-total.sql, primero corre el bloque final de ese archivo, que regresa el tope de
-- los créditos a 50. Sin mínimo, unos créditos que casi alcanzan dejarían por pagar centavos que la pasarela rechaza
-- update public.platform_settings
--    set value = value || '{"minChargeMxn": null, "minLineMxn": null, "oxxoMaxMxn": null}'::jsonb
--  where key = 'course_cart';
