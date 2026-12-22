-- El tope de los créditos sube de 50 a 100 por ciento de una compra (decisión de Ricardo de diciembre de 2026). Con eso, y con
-- un código de descuento si lo hay, el alumno puede llegar a pagar 0.
--
-- NO se ha aplicado a la base real. Se pega completo en SQL Editor cuando Ricardo dé su sí, y SOLO al final, cuando ya esté
--   1. la página publicada con el código de esta rama. La página anterior no sabe leer un total de 0
--   2. las funciones create-cart-checkout y send-emails publicadas con el código de esta rama
--   3. las migraciones 20270204000001_coupon_with_credits.sql y 20270204000002_credits_wait_for_refunds.sql, en ese orden.
--      Sin la segunda se podría gastar un crédito y luego devolver la compra que lo generó
--   4. los mínimos de supabase/manual/minimos-de-cobro.sql
-- Si falta alguna de las migraciones o el mínimo de una compra, no cambia nada. Se puede correr dos veces. No toca precios ni saldos.
--
-- Para deshacerlo, corre el bloque del final. Los créditos ya usados y las compras ya hechas se quedan como están

update public.platform_settings s
   set value = s.value || '{"maxSharePercent": 100}'::jsonb
 where s.key = 'credits'
   and to_regprocedure('public.credit_split(bigint[], bigint, numeric, bigint, bigint)') is not null
   and to_regprocedure('public.credit_opens_at(timestamptz, timestamptz, jsonb)') is not null
   and exists (select 1 from public.platform_settings c
     where c.key = 'course_cart' and (c.value ->> 'minChargeMxn')::numeric > 0);

-- Debe salir una fila con maxSharePercent en 100. Si sigue en 50, falta alguno de los pasos de arriba
select value from public.platform_settings where key = 'credits';

-- Deshacer
-- update public.platform_settings set value = value || '{"maxSharePercent": 50}'::jsonb where key = 'credits';
