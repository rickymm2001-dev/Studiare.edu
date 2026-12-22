#!/usr/bin/env bash
# Pruebas con varias conexiones a Postgres a la vez. Las demás pruebas SQL corren en una sola sesión, y
# lo que protegen el candado por día del libro de IA (ai_admit_v2) y el reclamo de la cola de lotes
# (ai_jobs_claim, con for update skip locked) solo se ve con sesiones distintas. Lo carga run.sh, que
# pone psql_run, $work, $here y $bin. Corre al final, sobre la misma base y con usuarios propios, y deja
# la cola de lotes sin trabajos pendientes. Cada bloque termina el script con un error si algo no cumple.
#   C1. Seis conexiones piden a la vez 10 llamadas con reserva de la misma alumna (revisión del hallazgo 1)
#   C2. Dos conexiones reclaman trabajos a la vez, una con su transacción abierta (revisión del hallazgo 14)
#   C3. Un reembolso y el acceso de la misma orden a la vez, con el candado de la orden (F1 endurecimiento)
#   C4. Dos pestañas confirman a la vez la misma compra en 0, con cupón y créditos (20270204000001)
#   C5. Dos compras distintas en 0 a la vez, con créditos que solo alcanzan para una

conc_fail() {
  echo "FALLA $1" >&2
  exit 1
}

run_concurrency_tests() {
  local out="$work/concurrencia"
  local go pid_a oks started elapsed
  local pids=()
  mkdir -p "$out"
  psql_run <<'SQL'
insert into auth.users (id, email, raw_user_meta_data) values
  ('c1500000-0000-0000-0000-000000000001', 'c15-admision@x.mx', '{"alias":"Admisión"}'),
  ('c1500000-0000-0000-0000-000000000002', 'c15-reclamo@x.mx', '{"alias":"Reclamo"}');
SQL

  # ---------------------------------------------------------------- C1. Admisión a la vez
  # Tope de 0.30 por alumna y 0.13 de reserva por llamada. Nadie asienta nada, como las llamadas en vuelo.
  # Sin la reserva pasarían las 60. Con ella pasan 3, las que entran mientras lo reservado no llega al tope
  # El tope es por día de México (ai_day). Si la medianoche cae a media prueba pasan 3 de un día y 3 del otro, 6 en total.
  # Con menos de 60 segundos para el cambio de día se espera a que pase
  psql_run -o /dev/null <<'SQL'
select pg_sleep(case when falta < 60 then falta + 1 else 0 end)
  from (select extract(epoch from date_trunc('day', ahora) + interval '1 day' - ahora)::double precision as falta
          from (select now() at time zone 'America/Mexico_City' as ahora) a) b;
SQL
  go="$(date -u -d '+2 seconds' '+%Y-%m-%d %H:%M:%S.%6N+00')"
  for session in 1 2 3 4 5 6; do
    {
      echo "select pg_sleep_until('$go'::timestamptz);"
      for _ in $(seq 10); do
        echo "select public.ai_admit_v2('c1500000-0000-0000-0000-000000000001', 'flashcards', false, 1000, 1000, 1, 0.3, null, 20, 12, 0.13);"
      done
    } | psql_run -At >"$out/admision_$session.out" &
    pids+=("$!")
  done
  for pid_a in "${pids[@]}"; do wait "$pid_a"; done
  oks="$(cat "$out"/admision_*.out | grep -c '^ok$' || true)"
  [ "$oks" = "3" ] || conc_fail "C1. Pasaron $oks de 60 llamadas a la vez y debían pasar 3"
  [ "$(cat "$out"/admision_*.out | grep -c '^budget_exceeded$' || true)" = "57" ] ||
    conc_fail "C1. Las demás no recibieron budget_exceeded"
  psql_run -At -c "select reserved_usd = 0.39 and calls = 3 from public.ai_usage_day where user_id = 'c1500000-0000-0000-0000-000000000001' and engine = 'flashcards'" |
    grep -qx t || conc_fail "C1. La reserva o las llamadas no quedaron en 0.39 y 3"
  echo "C1. De 60 llamadas a la vez desde 6 conexiones pasaron $oks, las que caben bajo el tope"

  # ---------------------------------------------------------------- C2. Reclamar sin dobles
  # La conexión A reclama 2 trabajos y mantiene su transacción abierta 3 segundos, con sus filas
  # bloqueadas. La B reclama 2 más en ese tiempo: con for update skip locked toma los otros 2 enseguida
  # y sin los de A. Sin skip locked esperaría a que A termine
  psql_run -o /dev/null <<'SQL'
update public.ai_jobs set status = 'failed', error = 'provider_error', input = null
  where status in ('queued', 'submitting');
select public.ai_job_enqueue('c1500000-0000-0000-0000-000000000002', 'forgetting', 'fgt_conc-reclamo-000' || n,
  '{"rule":"r"}'::jsonb, repeat('b', 64), 'forgetting.base.v1', 'claude-haiku-5-5', 12)
  from generate_series(1, 4) n;
SQL
  {
    echo "begin;"
    echo "select 'A', j ->> 'id' from jsonb_array_elements(public.ai_jobs_claim(2) -> 'jobs') j;"
    echo "select pg_sleep(3);"
    echo "commit;"
  } | psql_run -At >"$out/reclamo_a.out" &
  pid_a="$!"
  sleep 1
  started="$(date +%s.%N)"
  echo "select 'B', j ->> 'id' from jsonb_array_elements(public.ai_jobs_claim(2) -> 'jobs') j;" |
    psql_run -At >"$out/reclamo_b.out"
  elapsed="$(awk -v a="$started" -v b="$(date +%s.%N)" 'BEGIN { printf "%.2f", b - a }')"
  wait "$pid_a"
  [ "$(grep -c '^A|' "$out/reclamo_a.out" || true)" = "2" ] || conc_fail "C2. La conexión A no reclamó 2 trabajos"
  [ "$(grep -c '^B|' "$out/reclamo_b.out" || true)" = "2" ] || conc_fail "C2. La conexión B no reclamó 2 trabajos"
  [ "$(cat "$out"/reclamo_a.out "$out"/reclamo_b.out | cut -d'|' -f2 | sort -u | grep -c . || true)" = "4" ] ||
    conc_fail "C2. Dos conexiones reclamaron el mismo trabajo"
  awk -v e="$elapsed" 'BEGIN { exit !(e < 2.0) }' ||
    conc_fail "C2. La conexión B esperó $elapsed s a que A terminara, no se saltó sus filas"
  psql_run -At -c "select count(*) = 4 and count(distinct claim_id) = 2 from public.ai_jobs where job_key like 'fgt_conc-reclamo-%' and status = 'submitting'" |
    grep -qx t || conc_fail "C2. Los 4 trabajos no quedaron en 2 reclamos"
  echo "C2. Dos conexiones reclamaron 2 y 2 trabajos distintos, y B no esperó a A ($elapsed s)"

  # ---------------------------------------------------------------- C3. Reembolso contra el acceso de la compra
  # La conexión A da el acceso de una orden pagada (grant_for_order) y mantiene su transacción abierta 3
  # segundos. La B quita los accesos de la misma orden a un segundo (revoke_for_order). Con el candado de la
  # orden, B espera a que A termine, ve el acceso y lo quita (1). Sin el candado vería 0 accesos y el acceso
  # quedaría vivo después del reembolso. La orden es la de course_catalog_hardening_test.sql
  order="f1b70000-0000-0000-0000-0000000000c1"
  {
    echo "begin;"
    echo "select 'A', public.grant_for_order('$order');"
    echo "select pg_sleep(3);"
    echo "commit;"
  } | psql_run -At >"$out/orden_a.out" &
  pid_a="$!"
  sleep 1
  started="$(date +%s.%N)"
  echo "select 'B', public.revoke_for_order('$order', 'refund');" | psql_run -At >"$out/orden_b.out"
  elapsed="$(awk -v a="$started" -v b="$(date +%s.%N)" 'BEGIN { printf "%.2f", b - a }')"
  wait "$pid_a"
  [ "$(grep -c '^A|' "$out/orden_a.out" || true)" = "1" ] || conc_fail "C3. La conexión A no dio el acceso de la orden"
  [ "$(grep '^B|' "$out/orden_b.out" || true)" = "B|1" ] ||
    conc_fail "C3. El reembolso no quitó el acceso que la otra conexión estaba dando"
  awk -v e="$elapsed" 'BEGIN { exit !(e >= 1.0) }' ||
    conc_fail "C3. La conexión B no esperó a A ($elapsed s), la orden no se bloquea"
  psql_run -At -c "select count(*) = 1 and bool_and(revoked_at is not null and revoke_reason = 'refund') from public.access_grants where order_id = '$order'" |
    grep -qx t || conc_fail "C3. La orden no quedó con un solo acceso, quitado"
  echo "C3. El reembolso esperó a que se diera el acceso de la orden y lo quitó ($elapsed s)"

  # ---------------------------------------------------------------- C4. La compra en 0 desde dos pestañas
  # Cuatro conexiones confirman en el mismo instante la misma compra, que el cupón y los créditos dejan en 0. Usa los
  # usuarios de coupon_with_credits_test.sql. Todas deben recibir la misma compra, y los créditos, el cupón y el acceso
  # se usan una sola vez. Sin el candado por alumno se gastarían dos veces
  local cc_id="('7c' || substr(md5('coupon-credits-' || k), 3))::uuid"
  psql_run -o /dev/null <<SQL
create function public.conc_7c(k text) returns uuid language sql immutable as \$\$ select $cc_id \$\$;
insert into public.platform_settings (key, value) values
  ('feature_flags', '{"referralRewards": true}'),
  ('credits', '{"percent": 10, "availableAfterDays": 7, "expiresMonths": 12, "maxSharePercent": 100}'),
  ('course_cart', '{"maxItems": 10, "minChargeMxn": 10, "minLineMxn": 1}')
  on conflict (key) do update set value = public.platform_settings.value || excluded.value;
select public.settle_course_checkout(
  (public.open_course_checkout(public.conc_7c('f1'), array[public.conc_7c('X')], 'card', null, 900000, false)
    ->> 'checkout_id')::uuid, now() - interval '10 days', 'pi_7c_conc', 900000, 'mxn');
SQL
  go="$(date -u -d '+2 seconds' '+%Y-%m-%d %H:%M:%S.%6N+00')"
  pids=()
  for session in 1 2 3 4; do
    {
      echo "select pg_sleep_until('$go'::timestamptz);"
      echo "select concat_ws(' ', 'R', r ->> 'status', r ->> 'checkout_id') from public.open_course_checkout(public.conc_7c('ana'), array[public.conc_7c('A')], 'card', 'SIETEDIEZ', 0, true) as r;"
    } | psql_run -At >"$out/cero_$session.out" &
    pids+=("$!")
  done
  for pid_a in "${pids[@]}"; do wait "$pid_a"; done
  [ "$(cat "$out"/cero_*.out | grep -c '^R paid ' || true)" = "4" ] ||
    conc_fail "C4. Las cuatro pestañas debían recibir la compra pagada"
  [ "$(cat "$out"/cero_*.out | grep '^R paid ' | sort -u | grep -c . || true)" = "1" ] ||
    conc_fail "C4. Las cuatro pestañas debían recibir la misma compra"
  psql_run -At -c "select (select count(*) from public.course_checkouts where user_id = public.conc_7c('ana')) = 1 and (select sum(amount_mxn) from public.credit_ledger where user_id = public.conc_7c('ana') and kind = 'reserve') = -900 and public.credit_available(public.conc_7c('ana')) = 0 and (select count(*) from public.coupon_redemptions where user_id = public.conc_7c('ana')) = 1 and (select count(*) from public.access_grants where user_id = public.conc_7c('ana')) = 1" |
    grep -qx t || conc_fail "C4. Los créditos, el cupón o el acceso se usaron más de una vez"
  echo "C4. Cuatro pestañas confirmaron la misma compra en 0 y se hizo una sola vez"

  # ---------------------------------------------------------------- C5. Dos compras distintas con los mismos créditos
  # Tres amigos de Ana compran con dinero y le dejan 471.99. B cuesta 333.33 y Z cuesta 200, así que alcanza para una de
  # las dos y no para ambas. Una conexión pide B y otra pide Z en el mismo instante, las dos en 0. Pasa una sola, la otra
  # lee que el total cambió y el saldo nunca queda en negativo
  psql_run -o /dev/null <<'SQL'
do $$
declare
  u text;
  c uuid;
  v_ids uuid[] := array[public.conc_7c('A'), public.conc_7c('B'), public.conc_7c('C'), public.conc_7c('Z')];
begin
  foreach u in array array['f1', 'f2', 'f3'] loop
    c := (public.open_course_checkout(public.conc_7c(u), v_ids, 'card', null, 157333, false) ->> 'checkout_id')::uuid;
    if public.settle_course_checkout(c, now() - interval '10 days', 'pi_7c_c5_' || u, 157333, 'mxn') ->> 'status' <> 'paid'
    then
      raise exception 'FALLA C5. La compra de % debía pagarse', u;
    end if;
  end loop;
  if public.credit_available(public.conc_7c('ana')) <> 471.99 then
    raise exception 'FALLA C5. Ana debía tener 471.99 y tiene %', public.credit_available(public.conc_7c('ana'));
  end if;
end $$;
SQL
  go="$(date -u -d '+2 seconds' '+%Y-%m-%d %H:%M:%S.%6N+00')"
  pids=()
  for session in B Z; do
    {
      echo "select pg_sleep_until('$go'::timestamptz);"
      echo "select concat_ws(' ', 'R', coalesce(r ->> 'status', r ->> 'reason')) from public.open_course_checkout(public.conc_7c('ana'), array[public.conc_7c('$session')], 'card', null, 0, true) as r;"
    } | psql_run -At >"$out/distintas_$session.out" &
    pids+=("$!")
  done
  for pid_a in "${pids[@]}"; do wait "$pid_a"; done
  [ "$(cat "$out"/distintas_*.out | grep -c '^R paid$' || true)" = "1" ] ||
    conc_fail "C5. De las dos compras debía pasar una sola"
  [ "$(cat "$out"/distintas_*.out | grep -c '^R price_changed$' || true)" = "1" ] ||
    conc_fail "C5. La otra compra debía leer que el total cambió"
  psql_run -At -c "select (select sum(l.remaining) from public.credit_lots(public.conc_7c('ana')) l where l.state = 'live') in (138.66, 271.99) and (select bool_and(l.remaining >= 0) from public.credit_lots(public.conc_7c('ana')) l) and (select count(*) from public.course_checkouts where user_id = public.conc_7c('ana')) = 2" |
    grep -qx t || conc_fail "C5. Los mismos créditos pagaron dos compras"
  psql_run -c "drop function public.conc_7c(text)" >/dev/null
  echo "C5. De dos compras distintas a la vez con los mismos créditos pasó una sola"
}
