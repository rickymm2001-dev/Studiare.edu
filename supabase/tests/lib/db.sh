#!/usr/bin/env bash
# Funciones compartidas para levantar y migrar el Postgres temporal de las pruebas (D-069). Las cargan
# con source supabase/tests/run.sh (npm run test:sql) y scripts/calibration/selftest.sh (npm run
# calibration:selftest, B14 3.13). Corren igual en la sesión y en el CI, sin Docker. No tocan ninguna
# base que ya exista. Necesitan los binarios de PostgreSQL 15 o más reciente.
#
# El que carga este archivo define here, la carpeta supabase/tests. Antes de pg_start puede poner
# PG_TEST_PORT (54329 si falta) y PG_BIN. Las funciones dejan estas variables para quien las use
# bin, work, port y run_as. psql_run corre psql contra la base temporal, como superusuario. fixtures es
# una variable de psql con la carpeta tests/fixtures, para leer archivos con \set x `cat :'fixtures'/...`

# Levanta un Postgres temporal con un socket de Unix en su carpeta de trabajo y sin puerto de red
pg_start() {
  bin="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
  work="$(mktemp -d)"
  port="${PG_TEST_PORT:-54329}"
  run_as=()
  if [ "$(id -u)" = "0" ]; then
    chown postgres "$work"
    run_as=(runuser -u postgres --)
  fi
  # UTF8 y no el SQL_ASCII que daría un entorno sin idioma: Supabase es UTF8, y normalize() de la encuesta (B18) y las
  # expresiones regulares con caracteres Unicode solo se prueban de verdad así. El CI ya corría en UTF8
  "${run_as[@]}" "$bin/initdb" -D "$work/data" -A trust -U postgres -E UTF8 --locale=C.UTF-8 >/dev/null
  "${run_as[@]}" "$bin/pg_ctl" -D "$work/data" -o "-p $port -k $work -c listen_addresses=''" -l "$work/log" start >/dev/null
}

# Apaga el Postgres temporal y quita su carpeta. Se usa con trap pg_cleanup EXIT
pg_cleanup() {
  "${run_as[@]}" "$bin/pg_ctl" -D "$work/data" stop -m immediate >/dev/null 2>&1 || true
  rm -rf "$work"
}

psql_run() {
  "${run_as[@]}" "$bin/psql" -h "$work" -p "$port" -U postgres -d postgres -v ON_ERROR_STOP=1 -q \
    -v fixtures="$here/../../tests/fixtures" "$@"
}

# Deja la base como el proyecto real. Los stubs de Supabase, todas las migraciones en orden, los permisos,
# las que se vuelven a correr y los archivos manuales
pg_migrate() {
  psql_run -f "$here/stub_auth.sql"
  psql_run -f "$here/stub_storage.sql"
  # Todas por su número, menos los permisos por omisión, que se aplican después de 20270206000001 igual que en el real
  for migration in "$here"/../migrations/*.sql; do
    case "$migration" in
      */20270203000005_*) continue ;;
    esac
    psql_run -f "$migration"
    case "$migration" in
      */20270206000001_*) psql_run -f "$here/../migrations/20270203000005_default_privileges.sql" ;;
    esac
  done
  psql_run -f "$here/grants.sql"
  # Las migraciones que siguen al freno son idempotentes. Se corren otra vez, por su nombre, la de la foto
  # de perfil de B2, las dos de B7, las dos del plan Gratis de B8, la de cuentas y acceso de B9, las tres de
  # pagos de B10, las del banco en la nube de B11, las cuatro de la IA real de B12, la de Inglés médico de B13,
  # las de la calibración de B14, las tres de recordatorios, analítica y Cron de B15 y las dos de la encuesta de los
# primeros días de B18, para comprobarlo. Van en
  # el orden del proyecto real. Las de B8 vuelven a cerrar Party y los apuntes de la nube que la de Party de
  # B7 deja abiertos. La de B9 lleva una versión menor que las de B8, pero en el proyecto real se aplica
  # después de ellas, así que va después para probar ese orden y que no pise party_open, sync_push_records
  # ni user_plan. Las de B10 van después porque 20261019000001 trae otra versión de apply_payment_notice.
  # Las de B11 van después porque cierran las tablas del banco y el tope viejo de preguntas que dejaron las
  # anteriores. Las de B12 van al final y las de B14 después de ellas, porque la tercera de B14 redefine
  # bank_catalog_json de B11 con la llave calibration. Se nombran para que una migración nueva de otro
  # bloque no saque a ninguna de la lista.
  # 20261210000001 y 20261228000001 no se vuelven a correr solas. Si se vuelven a correr, después va 20261230000001
  # (la escalera), porque la primera redefine grant_access y my_access sin ai y la segunda vuelve a sembrar a Premium
  # con all_courses. 20261230000002_pro_ai va después de la escalera, porque necesita el alcance ai
  # 20270110000001_course_approval va después de todas las que definen has_access, los cuestionarios, el simulador de
  # parcial y el panel del instructor, porque redefine sus funciones con el estado pending
  # 20270118000001_stale_checkouts va después de 20270115000001_referral_credits, que trae la versión anterior de
  # open_course_checkout. Sin volver a correrla, las pruebas verían la función vieja
  # 20270118000002_outlines_course_access va después de las dos del plan Gratis de B8 y de 20261024000001, porque las
  # tres traen sync_push_records con la regla anterior de los apuntes y esta la deja con outlines_open
  # 20270118000003_admin_people_and_lesson_delete va al final, después de 20261210000001, 20261224000001 y
  # 20270110000001, que al repetirse regresan can_manage_lesson, catalog_protect_published, las funciones del panel del
  # instructor e instr_delete a su versión anterior, sin el estado archived. Sin volver a correrla, las pruebas verían
  # esas funciones viejas
  # 20270119000001_mercadopago_orders va después de 20270109000001, que al repetirse regresa attach_cart_session sin el
  # id de una order de la API de Orders
  # 20270120000001_playback_binge_alert no redefine nada de otra migración. Va al final solo para ver que se repite sin daño
  # 20270121000009_lesson_seen_marks va después de 20261212000001, que al repetirse regresa record_lesson_progress y
  # lesson_watch_percent a su versión anterior, la que solo cuenta las partes de Bunny
  # 20270121000002_my_quiz_attempts tampoco redefine nada. Solo agrega dos lecturas y se repite sin daño
  # 20270121000003_admin_order_search tampoco redefine nada. Va al final solo para ver que se repite sin daño
  # 20270121000004_instructor_quiz_results va después de 20261217000001_course_quizzes, que al repetirse regresa
  # quiz_attempt_visible a su versión anterior, la que dejaba al instructor leer los intentos de sus alumnos
  # 20270121000005_admin_settings_panel tampoco redefine nada de otra migración. Vuelve a armar el CHECK de la bitácora
  # con los tipos que ya tenga y repone su disparador, así que se repite sin daño
  # 20270121000008_expired_access tampoco redefine nada. Al repetirse no vuelve a sembrar el ajuste ni el tipo de correo
  # 20270122000003_course_payment_recheck tampoco redefine nada. Vuelve a armar el CHECK de la bitácora con los tipos que
  # ya tenga, así que se repite sin daño
  # 20270121000001_account_sanctions va al final, porque redefine has_access, lesson_playback_grant y open_plan_checkout,
  # y 20270110000001, 20261212000001 y 20261228000001 se repiten antes y las regresarían a la versión sin suspensión
  # 20270122000001_instructor_fixes va después de 20261224000001 y 20270110000001, que al repetirse regresan instr_students,
  # quiz_user_can_take e instr_set_status a su versión anterior (el cuestionario escondido abierto al alumno, el avance sin
  # la marca de clase vista y sin retirar de aprobación), y después de 20270121000009, que crea lesson_seen_marks. No redefine
  # nada de 20270121000001_account_sanctions, así que ir después de ella no le quita la suspensión a has_access
  # 20270122000002_admin_money_attention va después de 20261221000001, 20270101000001 y 20270113000001, que al repetirse
  # regresan admin_resolve_money_incident, admin_remove_waitlist_entry y las dos funciones de reseñas de exalumnos a su
  # versión anterior, sin los tipos nuevos ni el renglón de bitácora. Vuelve a armar el CHECK de la bitácora con los
  # tipos que ya tenga
  # 20270122000004_student_emails no redefine ninguna función de otra migración. Va al final para probar que se puede
  # repetir. Vuelve a armar el CHECK de la bitácora con los tipos que ya tenga y repone sus cuatro disparadores
  # 20270122000006_support_and_people_fixes va después de 20270118000003, que al repetirse regresa account_delete_blocker
  # y admin_delete_user a su versión sin el freno del saldo de comisiones. Quita y vuelve a crear my_course_support, que
  # gana una columna, y vuelve a armar el CHECK de la bitácora con los tipos que ya tenga. 20270116000001 no está en esta
  # lista y no puede entrar antes que esta sin quitar primero my_course_support, porque cambió lo que devuelve
  # 20270122000005_opening_tools tampoco redefine nada. Vuelve a armar el CHECK de la bitácora con los tipos que ya
  # tenga y repone sus funciones, así que se repite sin daño
  # 20270201000001_replace_pending_checkout va al final, porque 20270115000001, 20270118000001 y 20270122000002 traen la
  # versión anterior de quote_course_cart, de open_course_checkout y la limpieza, y de los avisos de un cobro por atender
  # 20270202000001_video_swap_when_ready va después de 20261212000001, que al repetirse regresa register_lesson_video a la
  # versión que cambiaba el video de la clase antes de que subiera
  # 20270202000002_refund_mixed_videos va después de 20270110000001, que al repetirse regresa course_order_watch_stats a la
  # versión que medía una clase a medio pasar a Bunny
  # 20270206000001_royalty_taxes va después de 20270111000001 y 20270121000004, que al repetirse regresan
  # sales_royalty_rows, admin_sales_by_instructor e instr_earnings_by_month a su versión con el IVA adentro
  # 20270205000001_student_dates va después de 20270121000005, que al repetirse regresa admin_panel_flags a la lista sin
  # studentDates, y al final de todo, porque lee las sanciones y los accesos
  # 20270209000002_instructor_panel_closing va después de 20261217000001, 20261224000001, 20270106000001,
  # 20270118000003, 20270122000001 y 20270202000001, que al repetirse regresan quiz_for_attempt, instr_delete_quiz, las
  # tres de la transcripción del instructor, instr_delete, quiz_user_can_take y las tres del cambio de video a su versión
  # anterior, la que contaba los intentos del equipo, no marcaba la transcripción ni sumaba las partes
  for name in \
    20261017000001_avatar_changed_at \
    20261018000001_party_cloud \
    20261019000001_referral_first_charge \
    20261021000001_free_plan_locks \
    20261021000002_free_plan_party_moderation \
    20261020000001_accounts_access \
    20261022000001_billing_emails \
    20261022000002_billing_plans \
    20261022000003_invoice_requests \
    20261023000001_bank_taxonomy \
    20261023000002_bank_core \
    20261023000003_bank_editorial \
    20261023000004_bank_sync \
    20261023000005_deck_catalog \
    20261023000006_bank_sync_cron \
    20261024000001_catalog_free_access_and_caps \
    20261026000001_ai_proxy_v2 \
    20261026000002_ai_jobs \
    20261026000003_ai_gate \
    20261026000004_ai_delete_my_data \
    20261027000001_english_section \
    20261028000001_model_core \
    20261028000002_calibration_job \
    20261028000003_model_reads \
    20261029000001_email_reminders \
    20261029000002_product_analytics \
    20261029000003_engagement_cron \
    20261029000004_delete_my_data_v4 \
    20261030000001_first_week_survey \
    20261030000002_survey_erase \
    20261031000001_cognitive_level \
    20261201000001_access_devices \
    20261210000001_course_catalog_access \
    20261210000002_instructor_is_not_team \
    20261212000001_lesson_video_progress \
    20261214000001_course_checkout \
    20261216000001_course_store \
    20261217000001_course_quizzes \
    20261218000001_attribution \
    20261219000001_course_admin \
    20261220000001_student_import \
    20261221000001_course_refunds \
    20261222000001_course_emails \
    20261223000001_commissions \
    20261224000001_instructor_panel \
    20261225000001_trigger_function_grants \
    20261226000001_my_commissions \
    20261227000001_reviews_booking \
    20261228000001_course_subscriptions \
    20261229000001_permissions_hardening \
    20261229000002_person_log \
    20261230000001_plan_scopes_ladder \
    20261230000002_pro_ai \
    20261231000001_device_single_session \
    20270101000001_course_waitlist \
    20270102000001_coupons \
    20270102000002_course_cart \
    20270103000001_role_audit_direct \
    20270103000002_delete_my_data_waitlist \
    20270103000003_my_order_access \
    20270103000004_course_payment_instructions \
    20270103000005_instructor_profiles \
    20270104000001_partial_exam \
    20270105000001_blog \
    20270106000001_lesson_transcripts \
    20270107000001_admin_access_gate \
    20270108000001_waitlist_early_code \
    20270109000001_course_cart_mercadopago \
    20270110000001_course_approval \
    20270110000002_people_directory \
    20270110000003_instructor_file \
    20270111000001_sales_insights \
    20270111000002_coupon_edit \
    20270111000003_commission_balance_payout \
    20270111000004_upcoming_admin \
    20270112000001_admin_as_instructor \
    20270113000001_alumni_reviews \
    20270114000001_waitlist_code_uses \
    20270115000001_referral_credits \
    20270117000001_instructor_extras \
    20270118000001_stale_checkouts \
    20270118000002_outlines_course_access \
    20270118000003_admin_people_and_lesson_delete \
    20270119000001_mercadopago_orders \
    20270120000001_playback_binge_alert \
    20270121000009_lesson_seen_marks \
    20270121000002_my_quiz_attempts \
    20270121000003_admin_order_search \
    20270121000004_instructor_quiz_results \
    20270121000005_admin_settings_panel \
    20270121000008_expired_access \
    20270121000001_account_sanctions \
    20270122000001_instructor_fixes \
    20270122000002_admin_money_attention \
    20270122000003_course_payment_recheck \
    20270122000004_student_emails \
    20270122000006_support_and_people_fixes \
    20270122000005_opening_tools; do
    psql_run -f "$here/../migrations/$name.sql"
  done
  # Las piezas con delete o drop que se pegan a mano en el proyecto real también tienen que correr limpias
  # y repetirse sin daño sobre una base ya migrada. ejecutar-en-sql-editor.sql ya trae las piezas de B10,
  # así que pegarlo otra vez no deshace los pagos de B10
  psql_run -f "$here/../manual/ejecutar-en-sql-editor.sql"
  psql_run -f "$here/../manual/ejecutar-en-sql-editor.sql"
  psql_run -f "$here/../manual/party-dueno-al-borrar-cuenta.sql"
  psql_run -f "$here/../manual/party-dueno-al-borrar-cuenta.sql"
  psql_run -f "$here/../manual/pagos-b10.sql"
  psql_run -f "$here/../manual/pagos-b10.sql"
  # Con B15, banco-b11.sql, la pieza 4 de ejecutar-en-sql-editor.sql, ia-b12.sql y la Sección con delete de
  # 20261029000004_delete_my_data_v4.sql traen la misma versión final de delete_my_data (v4), con lo de B11, los
  # trabajos de IA y los recordatorios y la analítica. Se pegan en cualquier orden y se repiten sin daño.
  # ia-b12.sql va al final
  psql_run -f "$here/../manual/banco-b11.sql"
  psql_run -f "$here/../manual/banco-b11.sql"
  psql_run -f "$here/../manual/ejecutar-en-sql-editor.sql"
  psql_run -f "$here/../manual/ejecutar-en-sql-editor.sql"
  psql_run -f "$here/../manual/ia-b12.sql"
  psql_run -f "$here/../manual/ia-b12.sql"
  # Las migraciones del cierre van al final de todo, en el orden en que se aplican en el proyecto real (deploy/a2.json y
  # docs/DESPLIEGUE.md). Van por su número, menos 20270203000005, que va después de 20270206000001. Van después de los
  # archivos manuales porque ejecutar-en-sql-editor.sql trae report_client_error en su versión anterior y la regresaría.
  # scripts/deploy/coverage.test.ts revisa que esta lista y la de a2 sean iguales
  # Tres de las 20270215 tienen que ir después de lo que ya se repitió arriba. 20270215000001_calendar_dates después de
  # 20270205000001, que regresa my_student_dates, save_student_date, student_dates_shown y la política
  # student_dates_select_own a su versión anterior. 20270215000003_instructor_subject_video después de 20261224000001 y
  # 20270118000003, que regresan instr_get_subject sin has_video, video_pending ni file_count.
  # 20270215000006_review_events_v2 después de 20261028000002, que regresa calibration_activity a la versión que cuenta
  # los repasos deshechos
  for name in \
    20270201000001_replace_pending_checkout \
    20270202000001_video_swap_when_ready \
    20270202000002_refund_mixed_videos \
    20270203000001_rate_limits \
    20270203000002_security_alerts \
    20270203000003_public_surface \
    20270203000004_direct_writes_closed \
    20270203000006_active_device_never_null \
    20270203000007_rate_limit_actions \
    20270204000001_coupon_with_credits \
    20270204000002_credits_wait_for_refunds \
    20270205000001_student_dates \
    20270206000001_royalty_taxes \
    20270203000005_default_privileges \
    20270207000001_video_sweep \
    20270208000001_course_deletion \
    20270209000001_account_erase_guards \
    20270209000002_instructor_panel_closing \
    20270209000003_admin_closing \
    20270209000004_video_youtube_fallback \
    20270210000001_instructor_payouts \
    20270211000001_alumni_reviews_noe \
    20270212000001_alumni_research_form \
    20270213000001_payment_wallet \
    20270214000001_audit_fixes \
    20270215000001_calendar_dates \
    20270215000002_instructor_activity \
    20270215000003_instructor_subject_video \
    20270215000004_sales_series_detail \
    20270215000005_people_directory_state \
    20270215000006_review_events_v2 \
    20270215000007_support_reply_default \
    20270216000001_reminder_time_zones \
    20270216000002_student_read_speed; do
    psql_run -f "$here/../migrations/$name.sql"
  done
  # Lo nuevo nace cerrado (20270203000005). Se revisa aquí con una tabla y una función de prueba
  psql_run -f "$here/default_privileges_test.sql"
  # Solo en las pruebas, las funciones de pg_temp se llaman como anon o authenticated y necesitan el execute de todos
  psql_run -c 'alter default privileges grant execute on functions to public;'
}
