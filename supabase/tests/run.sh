#!/usr/bin/env bash
# Prueba el esquema de Supabase en un Postgres local temporal (D-069). Uso: npm run test:sql
# Necesita los binarios de PostgreSQL 15 o más reciente. No toca ninguna base existente.
# Levantar y migrar la base temporal vive en lib/db.sh, que también usa npm run calibration:selftest
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=supabase/tests/lib/db.sh
source "$here/lib/db.sh"
trap pg_cleanup EXIT
pg_start
pg_migrate
# La regla de dispositivos de A1 (código y tope de dos) se comprueba como llega de la migración y se afloja
# para las pruebas anteriores, que registran varios dispositivos sin código. access_devices_test.sql la
# vuelve a poner estricta
psql_run -f "$here/device_policy_setup.sql"
psql_run -f "$here/rls_test.sql"
psql_run -f "$here/device_barrier_test.sql"
psql_run -f "$here/sync_test.sql"
psql_run -f "$here/payments_test.sql"
psql_run -f "$here/referral_first_charge_test.sql"
psql_run -f "$here/privacy_test.sql"
psql_run -f "$here/ai_hosted_test.sql"
psql_run -f "$here/settings_test.sql"
psql_run -f "$here/billing_portal_test.sql"
psql_run -f "$here/client_errors_test.sql"
psql_run -f "$here/admin_users_test.sql"
psql_run -f "$here/function_grants_test.sql"
psql_run -f "$here/plan_prices_test.sql"
psql_run -f "$here/avatars_test.sql"
psql_run -f "$here/party_cloud_test.sql"
psql_run -f "$here/free_plan_locks_test.sql"
psql_run -f "$here/free_plan_party_moderation_test.sql"
psql_run -f "$here/accounts_b9_test.sql"
psql_run -f "$here/billing_emails_test.sql"
psql_run -f "$here/billing_plans_test.sql"
psql_run -f "$here/invoice_requests_test.sql"
psql_run -f "$here/bank_core_test.sql"
psql_run -f "$here/bank_editorial_test.sql"
psql_run -f "$here/physician_pay_test.sql"
psql_run -f "$here/bank_sync_test.sql"
psql_run -f "$here/deck_catalog_test.sql"
# La prueba de Inglés médico compara la función SQL de la fuente del texto con passageSource.ts sobre la misma
# lista de casos, y psql la lee de esta ruta
export PASSAGE_SOURCES_FILE="$here/../../tests/fixtures/passage-sources.json"
psql_run -f "$here/english_section_test.sql"
psql_run -f "$here/ai_proxy_v2_test.sql"
psql_run -f "$here/ai_jobs_test.sql"
psql_run -f "$here/ai_gate_test.sql"
psql_run -f "$here/calibration_test.sql"
# Deshacer un repaso y el estado de un mazo (20270215000006_review_events_v2.sql). Que los eventos nuevos entren con versión
# 2, que deshacer solo agregue y que la calibración no cuente lo deshecho. Va después de calibration_test.sql, que deja la
# calibración sin corridas en curso. Prefijo d6 y se deshace entera
psql_run -f "$here/review_events_v2_test.sql"
psql_run -f "$here/model_reads_test.sql"
# B15. Los recordatorios, la analítica y la programación con Cron. Van al final de la lista de pruebas porque
# apartan lo que otras dejaron en las colas de correos y de eventos
psql_run -f "$here/reminders_test.sql"
psql_run -f "$here/analytics_test.sql"
psql_run -f "$here/engagement_cron_test.sql"
# B18. La encuesta de los primeros días. Vacía su propia tabla para armar casos conocidos, así que va después de
# todo lo demás que pudiera contestarla. Compara survey_comment_ok con la lista de comentarios que también lee Vitest
# (src/config/surveys.test.ts), y psql la lee de esta ruta
export SURVEY_COMMENTS_FILE="$here/../../tests/fixtures/survey-comments.json"
psql_run -f "$here/first_week_survey_test.sql"
# F1 de pregrado. El contrato de datos del catálogo, los productos, las órdenes y los accesos, por rol. Usa
# usuarios y catálogo propios y deja todo como estaba salvo su preparación
psql_run -f "$here/course_catalog_access_test.sql"
# F1 endurecimiento. Lo que cerró la revisión de Opus. El instructor como alumno, un acceso por orden, órdenes
# únicas, lo publicado que no se retira y las fugas pequeñas. Usa usuarios y catálogo propios (prefijo f1b)
psql_run -f "$here/course_catalog_hardening_test.sql"
# C1. Video. La puerta de reproducción, el progreso y la subida, por rol. Usa usuarios y catálogo propios (prefijo c1)
psql_run -f "$here/lesson_video_progress_test.sql"
# B1. Pago único. Abrir la orden, liquidarla, el reembolso y la disputa, y los permisos de cada función, por rol. Usa
# usuarios y catálogo propios (prefijo b1)
psql_run -f "$here/course_checkout_test.sql"
# C2. Tienda y Mis cursos. Los materiales de cada clase, la descarga de sus archivos del bucket privado y la lista de
# clases con acceso vigente, por rol. Usa usuarios y catálogo propios (prefijo c2)
psql_run -f "$here/course_store_test.sql"
# C3. Cuestionarios. Las cuatro clases de pregunta, que la correcta no salga antes de enviar, el acceso por clase, bloque y
# materia, el tiempo límite, los intentos que solo se agregan y los roles. Usa usuarios y catálogo propios (prefijo c3)
psql_run -f "$here/course_quizzes_test.sql"
# M3. Correos de la compra. Encolar al dar el acceso y al nacer la ficha, sin duplicar y sin romper el cobro. Usa
# usuarios y catálogo propios (prefijo d3) y se deshace entera
psql_run -f "$here/course_emails_test.sql"
# M2. La importación de alumnos. import_student_access da los accesos de migración sin repetir, solo con la llave de
# servicio. Usa usuarios y catálogo propios (prefijo 5d y llaves m2test)
psql_run -f "$here/student_import_test.sql"
# E1. Atribución. Herencia de la cadena, primer enlace para siempre, la ventana del alta y quién ve al promotor. Usa
# usuarios propios (prefijo e1)
psql_run -f "$here/attribution_test.sql"
# D2. Panel de administrador de cursos. Accesos a mano, compras, productos y precios, instructores y avisos, por rol,
# y la bitácora que solo se agrega. Usa usuarios y catálogo propios (prefijo d2)
psql_run -f "$here/course_admin_test.sql"
psql_run -f "$here/course_refunds_test.sql"
# E2. Comisiones. El libro que solo se agrega, 20 y 10 por ciento, reversas, el corte mensual y los pagos, por rol. Usa
# usuarios y catálogo propios (prefijo e2)
psql_run -f "$here/commissions_test.sql"
# D1. Panel de instructor. Crear y publicar materia, bloque, clase y cuestionario, lo ajeno, precio y dueño que no se tocan, alumnos y ventas,
# archivos con ruta del servidor y página de citas. Usa usuarios y catálogo propios (prefijo d1) y se deshace entera
psql_run -f "$here/instructor_panel_test.sql"
# E2 y D1, pendientes. La vista del promotor de sus propias comisiones (my_commissions) y el candado que impide esconder el
# cuestionario que sostiene una clase publicada. Usa usuarios propios (prefijo e3) y se deshace entera
psql_run -f "$here/my_commissions_test.sql"
# G3. Asesorías y reseñas. La página de citas solo con acceso vigente, una reseña por cuenta y materia solo con acceso,
# las escondidas no salen, la bitácora del panel y la tabla cerrada a la API. Usa usuarios y catálogo propios (prefijo g3)
psql_run -f "$here/reviews_booking_test.sql"
# B3. Suscripciones Plus, Pro y Premium. Dar y renovar acceso sin duplicar, terminar, avisos fuera de orden, el cobro del plan y
# los permisos. Usa usuarios y catálogo propios (prefijo b3) y se deshace entera
psql_run -f "$here/course_subscriptions_test.sql"
# Auditoría de permisos del 2026-12-10. La lectura directa de access_grants solo del admin, el alta y la baja de promotores por
# la compuerta del admin y sin darse de alta a uno mismo, el pago de comisiones que no va a la propia cuenta y el filtro de
# instructor en la lista de usuarios. Usa usuarios y catálogo propios (prefijo f9) y se deshace entera
psql_run -f "$here/permissions_hardening_test.sql"
# Bitácora de una persona (admin_person_log). Solo el admin la llama, junta las tres bitácoras en orden y no filtra correos ni ids
# del actor. Usa usuarios propios (prefijo e7) y se deshace entera
psql_run -f "$here/person_log_test.sql"
# Bitácora de los cambios de rol hechos directo en user_roles (origin direct) sin doble renglón con set_user_role. Usa usuarios
# propios (prefijo e9) y se deshace entera
psql_run -f "$here/role_audit_direct_test.sql"
# Borrar mis datos con el registro anticipado (course_waitlist, por cuenta y por correo). Usa usuarios propios (prefijo ee) y se
# deshace entera
psql_run -f "$here/delete_my_data_waitlist_test.sql"
# Hasta cuándo tiene acceso el alumno por cada compra pagada (my_order_access). Usa usuarios y catálogo propios (prefijo ea) y se
# deshace entera
psql_run -f "$here/my_order_access_test.sql"
# La ficha de OXXO y las instrucciones de SPEI de una compra pendiente (course_payment_instructions). Prefijo ec, se deshace entera
psql_run -f "$here/course_payment_instructions_test.sql"
# Las funciones de accesos a mano de F1 con la puerta del panel (revisión de seguridad de pagos, m0). Prefijo f1, se deshace entera
psql_run -f "$here/admin_access_gate_test.sql"
# B3. La escalera de planes. Premium da herramientas e IA y ningún curso, Pro los cursos con asesorías, Plus solo herramientas, has_ai_access y
# la forma del alcance ai. Usa usuarios y catálogo propios (prefijo b4) y se deshace entera
psql_run -f "$here/plan_scopes_ladder_test.sql"
# Registro anticipado de cursos próximos. La bandera courseWaitlist, el alta abierta a anon con su freno de abuso, las tablas
# cerradas a la API y las funciones de admin. Usa usuarios propios (prefijo a1000000) y se deshace entera
psql_run -f "$here/course_waitlist_test.sql"
# El código de descuento del registro anticipado (20270108000001_waitlist_early_code.sql). Lugares con tope, el correo encolado
# al registro sin dirección en la cola, la baja y a quién va cada correo. Usa un curso propio (prueba-codigo-c1) y se deshace entera
psql_run -f "$here/waitlist_early_code_test.sql"
# Cupones (20270102000001_coupons.sql). Alta y cambios del admin, reparto al centavo, mínimos, alcance, vigencia y topes.
# Usa usuarios y catálogo propios (prefijo d4) y cada sección se deshace
psql_run -f "$here/coupons_test.sql"
# Carrito con una sola orden de pago (20270102000002_course_cart.sql). Hijas, pago, devolución de una hija, contracargo de
# todo, comisión por hija, un solo correo y que la orden suelta no cambie. Usa usuarios y catálogo propios (prefijo d5)
psql_run -f "$here/course_cart_test.sql"
# El carrito cobrado con Mercado Pago (20270109000001_course_cart_mercadopago.sql). Prefijo 9d, cada sección se deshace
psql_run -f "$here/course_cart_mercadopago_test.sql"
# La limpieza de compras vencidas (20270118000001_stale_checkouts.sql). Lo que cierra y lo que no toca va en las dos
# pruebas del carrito de arriba (N2, P8 y P13). Esta simula pg_cron con stub_cron_vault.sql para ver el trabajo de cada
# 15 minutos
psql_run -f "$here/stale_checkouts_cron_test.sql"
# Perfil público del instructor (20270103000005_instructor_profiles.sql). La tabla no se lee directo, la lectura pública sin correo ni id,
# el guardado con sus validaciones, la revisión al cambiar algo, la foto en dos pasos y la publicación del admin con bitácora.
# Usa usuarios y catálogo propios (prefijo f4) y se deshace entera
psql_run -f "$here/instructor_profiles_test.sql"
# Ficha del instructor (20270110000003_instructor_file.sql). Los datos nuevos con sus validaciones, la fecha de nacimiento fuera de
# lo público, la revisión por partes, lo que escribe el admin, la foto con sus políticas y la solicitud con su correo.
# Usa usuarios y catálogo propios (prefijo if) y se deshace entera
psql_run -f "$here/instructor_file_test.sql"
# Los seis datos del perfil del instructor (20270117000001_instructor_extras.sql, lámina 7). Prefijo ix y se deshace entera
psql_run -f "$here/instructor_extras_test.sql"
# Tabla de personas (20270110000002_people_directory.sql). Nombre completo y universidad, búsqueda, filtros, cursos vigentes,
# conteos, la baja de un solo dispositivo y el borrado de mis datos. Usa usuarios y catálogo propios (prefijo pd) y se deshace entera
psql_run -f "$here/people_directory_test.sql"
# Simulador de parcial (20270104000001_partial_exam.sql). Sin la correcta antes de entregar, acceso por bloque, reparto entre
# clases, entregar una sola vez, tolerancia y vencidos, solo se agrega y el tope por día. Usa usuarios y catálogo propios (prefijo px)
psql_run -f "$here/partial_exam_test.sql"
# Blog (20270105000001_blog.sql). La tabla no se lee directo, la lectura pública solo de entradas publicadas y sin id ni correo, las
# validaciones, el orden y las páginas, publicar y despublicar con bitácora. Usa usuarios propios (prefijo b5) y se deshace entera
psql_run -f "$here/blog_test.sql"
# Transcripción de la clase (20270106000001_lesson_transcripts.sql). La tabla no se lee directo, guardar, publicar y corregir
# como el instructor dueño, la lectura del alumno solo publicada y con acceso vigente, otro dispositivo, el admin con bitácora y
# las validaciones con su hint. Usa usuarios y catálogo propios (prefijo lt) y se deshace entera
psql_run -f "$here/lesson_transcripts_test.sql"
# Aprobación de cursos, clases de muestra y precios en borrador (20270110000001_course_approval.sql). Se deshace al final.
# Su primera aserción recorre el catálogo que sembraron las demás, por eso va después de todas las de cursos
psql_run -f "$here/course_approval_test.sql"
# Ventas del tablero del admin y la regalía de la plataforma (20270111000001_sales_insights.sql). Cada rango de la gráfica, ingresos,
# ventas por instructor, una compra por su id, términos por fecha y reparto al centavo. Prefijo b7 y se deshace entera
psql_run -f "$here/sales_insights_test.sql"
# Editar y eliminar cupones (20270111000002_coupon_edit.sql). Solo afecta compras nuevas, códigos de 4 a 15 sin guion. Prefijo b8
psql_run -f "$here/coupon_edit_test.sql"
# Comisión a dos niveles, corte automático y pago del saldo completo (20270111000003_commission_balance_payout.sql). Prefijo b9.
# La segunda simula pg_cron con stub_cron_vault.sql para ver la tarea del día 1 de cada mes
psql_run -f "$here/commission_balance_payout_test.sql"
psql_run -f "$here/commission_cron_test.sql"
# Próximos cursos desde el panel (20270111000004_upcoming_admin.sql). Crear, editar, activar, eliminar sin borrar registros, conteos
# y el código sin tope. Prefijo ba y se deshace entera
psql_run -f "$here/upcoming_admin_test.sql"
# Un administrador también puede ser instructor (20270112000001_admin_as_instructor.sql). Prefijo ad y se deshace entera
psql_run -f "$here/admin_as_instructor_test.sql"
# Encuesta y reseñas de exalumnos (20270113000001_alumni_reviews.sql). Prefijo ar y se deshace entera
psql_run -f "$here/alumni_reviews_test.sql"
# La encuesta de alumnos de Noé (20270211000001_alumni_reviews_noe.sql). Prefijo an y se deshace entera
psql_run -f "$here/alumni_reviews_noe_test.sql"
psql_run -f "$here/alumni_research_form_test.sql"
# La billetera de una compra, Apple Pay o Google Pay (20270213000001_payment_wallet.sql). Prefijo 7a y se deshace entera
psql_run -f "$here/payment_wallet_test.sql"
# Créditos por invitar (20270115000001_referral_credits.sql). Quién gana y quién no, reparto con topes, apartar, usar y regresar,
# devolución, contracargo, deuda, vencimiento, lo que ve el alumno y permisos. Prefijo cd y cada sección se deshace
psql_run -f "$here/referral_credits_test.sql"
# Seguimiento por WhatsApp y Meet (20270116000001_course_support.sql). Prefijo ws y se deshace entera
psql_run -f "$here/course_support_test.sql"
# Endurecimiento de la auditoría del 16 de diciembre (20270116000901_audit_hardening.sql). Prefijo ah y se deshace entera
psql_run -f "$here/audit_hardening_test.sql"
# Reglas por fila que calculan la sesión una vez por consulta (20270116000902_rls_initplan.sql)
psql_run -f "$here/rls_initplan_test.sql"
# Apuntes en la nube con un curso vigente (20270118000002_outlines_course_access.sql). Quien tiene un curso o las
# herramientas guarda sus apuntes sin plan de pago, y sin nada no. Prefijo 0c y se deshace entera
psql_run -f "$here/outlines_course_access_test.sql"
# Eliminar una clase (se archiva y conserva su historia) y eliminar una cuenta desde Personas
# (20270118000003_admin_people_and_lesson_delete.sql). Prefijo ap y se deshace entera
psql_run -f "$here/admin_people_and_lesson_delete_test.sql"
# Alerta por consumo raro (20270120000001_playback_binge_alert.sql). Quién dispara y quién no, sin duplicar, los umbrales de
# platform_settings y el trabajo de cada media hora con la imitación de pg_cron. Va después de las pruebas de cursos, porque
# antes de sus casos atiende lo que ellas dejaron en la bitácora de entregas. Prefijo bb y se deshace entera
psql_run -f "$here/playback_binge_alert_test.sql"
# El avance de las clases (20270121000009_lesson_seen_marks.sql). Progreso en clases de YouTube con los mismos topes,
# la marca de clase vista aparte de lo reproducido y my_lesson_progress. Prefijo 5e y se deshace entera
psql_run -f "$here/lesson_seen_marks_test.sql"
# Historial de cuestionarios del alumno (20270121000002_my_quiz_attempts.sql). La pantalla de inicio que no abre el reloj, los
# intentos propios sin respuestas, Mis calificaciones por curso, quién ya no tiene acceso y que nada se escribe. Prefijo mq y
# se deshace entera
psql_run -f "$here/my_quiz_attempts_test.sql"
# Buscador de compras y detalle de una orden (20270121000003_admin_order_search.sql). Por correo, fechas, estado, forma de
# pago e identificador de la pasarela, las páginas, el detalle con su acceso y su devolución, y que solo lean. Prefijo 0b y
# se deshace entera
psql_run -f "$here/admin_order_search_test.sql"
# Panel del instructor de la auditoría (20270121000004_instructor_quiz_results.sql). El instructor ya no lee intentos ajenos
# por la API y el alumno sigue leyendo los suyos, los resultados por cuestionario con su estado calibrando, lo que le toca
# de sus ventas y mover una clase a otra unidad. Prefijo iq y se deshace entera
psql_run -f "$here/instructor_quiz_results_test.sql"
# Funciones, reglas y bitácora global del administrador (20270121000005_admin_settings_panel.sql). Prender y apagar una
# bandera, cambiar una regla dentro de su rango, lo que la base rechaza, el rastro de cada ajuste sin textos y la bitácora
# por tipo, por fechas y por páginas. Prefijo 0c y se deshace entera
psql_run -f "$here/admin_settings_panel_test.sql"
# Accesos vencidos y aviso de vencimiento por correo (20270121000008_expired_access.sql). Lo vencido, lo devuelto y lo
# quitado sin el motivo guardado, lo que ya se renovó, y el aviso a 30 y a 7 días que nace apagado, sale una vez y respeta
# la baja del alumno. Prefijo xv y se deshace entera
psql_run -f "$here/expired_access_test.sql"
# Volver a consultar el pago de una compra del carrito que se quedó pendiente (20270122000003_course_payment_recheck.sql).
# Quién puede consultar, el renglón de la bitácora por cada consulta, la lectura del servidor y que liquidar con el id de
# aviso de la consulta no duplica pagos, accesos, comisiones, créditos ni el correo. Prefijo 7c y se deshace entera
psql_run -f "$here/course_payment_recheck_test.sql"
# Sanciones a una cuenta (20270121000001_account_sanctions.sql). Suspender y levantar, lo que bloquea la suspensión, quitar un
# acceso de compra sin tocar el dinero (nace apagado) y el aviso del correo sancionado. Va antes de access_devices_test.sql,
# que prende la regla del dispositivo. Prefijo a5 y se deshace entera
psql_run -f "$here/account_sanctions_test.sql"
# Arreglos del panel del instructor (20270122000001_instructor_fixes.sql). El cuestionario escondido cerrado al alumno, con
# el intento con tiempo que ya corría y las calificaciones que se conservan, el avance de Mis alumnos con la marca de clase
# vista y retirar de aprobación con lo que lleva dentro. Va antes de access_devices_test.sql, que prende la regla del
# dispositivo. Prefijo f1 y se deshace entera
psql_run -f "$here/instructor_fixes_test.sql"
# Cobros por atender, correos fallidos y huecos de la bitácora del admin (20270122000002_admin_money_attention.sql). El
# aviso de un pago con otro monto o que ya era de otra compra, la lista con qué actuar, dar el acceso sin marcar la orden
# pagada, cerrar como devuelto por fuera, volver a poner un correo fallido en la cola y los renglones de la lista de
# espera y de las reseñas de exalumnos. Prefijo 4a y se deshace entera
psql_run -f "$here/admin_money_attention_test.sql"
# Los correos al alumno que faltaban (20270122000004_student_emails.sql). La solicitud de devolución resuelta y la
# devolución hecha, el aviso de que un curso del registro anticipado ya abrió, el acceso dado a mano, la ficha de OXXO o
# SPEI vencida y el correo que gasta sus intentos sin poder cerrarse. Nada manda un correo, solo se revisa lo que queda
# en la cola.
# Prefijo 5e y se deshace entera
psql_run -f "$here/student_emails_test.sql"
# Seguimiento sin sesión en vivo, grupos que el equipo corrige y el freno del saldo de comisiones
# (20270122000006_support_and_people_fixes.sql). has_live solo con enlace guardado, cambiar el nombre de un grupo, sacar a
# un integrante y deshacer el grupo con nota y renglón en la bitácora, y que una cuenta con saldo de comisiones no se
# elimina hasta saldarlo. Va antes de access_devices_test.sql, que prende la regla del dispositivo. Prefijo 6f y se
# deshace entera
psql_run -f "$here/support_and_people_fixes_test.sql"
# Herramientas del día de la apertura (20270122000005_opening_tools.sql). La lista de cuentas migradas sin contraseña
# y lo que dice la ficha de una persona, dar acceso a varios a la vez con el mismo renglón que el acceso manual de uno,
# sin correos, sin cuentas nuevas y sin tocar los libros, y el aviso general con su lectura pública. Va antes de
# access_devices_test.sql, que prende la regla del dispositivo. Prefijo 4b y se deshace entera
psql_run -f "$here/opening_tools_test.sql"
# El video nuevo entra solo cuando está listo (20270202000001_video_swap_when_ready.sql). Una subida no toca la clase, el
# cambio con su duración, la duración que no cuadra, regresar a YouTube y volver a poner el de Bunny, y los permisos. Va
# antes de access_devices_test.sql, que prende la regla del dispositivo. Prefijo a2f2 y se deshace entera
psql_run -f "$here/video_swap_test.sql"
# El reloj que pone los videos sin nadie en la página (20270207000001_video_sweep.sql). Lo que toca revisar, que resuelva con
# las mismas reglas del panel y sin dar el sí a nada, lo que se puede limpiar, seguir una subida cortada, el tope y los tipos
# permitidos, el trabajo de Cron con su ficha y los permisos. Prefijo a7f7 y se deshace entera
psql_run -f "$here/video_sweep_test.sql"
# Tope de peticiones por cuenta (20270203000001_rate_limits.sql y 20270203000007_rate_limit_actions.sql). Prefijo e1 y se deshace entera
psql_run -f "$here/rate_limits_test.sql"
# Las alertas por correo y las alertas nuevas (20270203000002_security_alerts.sql). Prefijo e2 y se deshace entera
psql_run -f "$here/security_alerts_test.sql"
# Lo que se ve y se llama sin cuenta (20270203000003_public_surface.sql). Prefijo e3 y se deshace entera
psql_run -f "$here/public_surface_test.sql"
# Los permisos de tabla que se quitaron (20270203000004_direct_writes_closed.sql). Solo mira permisos
psql_run -f "$here/direct_writes_test.sql"
# La barrera del dispositivo nunca contesta null (20270203000006_active_device_never_null.sql). Prefijo e4 y se deshace entera
psql_run -f "$here/active_device_never_null_test.sql"
# Cupón y créditos en la misma compra (20270204000001_coupon_with_credits.sql). La cuenta con la tabla de
# tests/fixtures/credit-split-cases.json, llegar a 0 sin pasarela, el doble clic, lo que genera y lo que se devuelve.
# También que los créditos esperen al plazo de devolución (20270204000002_credits_wait_for_refunds.sql).
# Prefijo 7c y cada sección se deshace
psql_run -f "$here/coupon_with_credits_test.sql"
# Fechas importantes del alumno (20270205000001_student_dates.sql). El alumno solo ve y cambia las suyas, el instructor ve
# las de sus alumnos con acceso vigente y solo de su materia, nunca las privadas, el visitante nada, y las validaciones del
# servidor. Va antes de access_devices_test.sql, que prende la regla del dispositivo. Prefijo 7d y se deshace entera
psql_run -f "$here/student_dates_test.sql"
# Eliminar un curso (20270208000001_course_deletion.sql). Pedirlo, autorizarlo, eliminarlo directo y restaurarlo, quién puede
# cada cosa, que deje de venderse con lo que lleva dentro sin quitarle nada a quien ya lo tiene, el candado del estado, el
# aviso al instructor y la bitácora. Va antes de access_devices_test.sql. Prefijo 8d y se deshace entera
psql_run -f "$here/course_deletion_test.sql"
# Cierre del panel de Administración (20270209000003_admin_closing.sql). El filtro de cuentas suspendidas en Personas, los
# alumnos nuevos de Inicio sin las cuentas migradas, el total de la compra en un cobro repetido del carrito y el trabajo de
# Cron del aviso de vencimiento con una imitación de pg_cron. Va antes de access_devices_test.sql, que prende la regla del
# dispositivo. Prefijo ac y se deshace entera
psql_run -f "$here/admin_closing_test.sql"
# El respaldo con YouTube (20270209000004_video_youtube_fallback.sql). Solo el admin prende la regla, con su renglón en la
# bitácora. Prendida, la parte con YouTube sale de YouTube sin el id de Bunny y las revisiones de sesión, dispositivo,
# suspensión y acceso siguen igual. Va antes de access_devices_test.sql. Prefijo 9a7 y se deshace entera
psql_run -f "$here/video_youtube_fallback_test.sql"
# La regalía sin IVA y el reporte del mes (20270206000001_royalty_taxes.sql). Una tabla de casos con IVA y con IVA en 0,
# que los renglones, el total y las partes cuadren al centavo, el ajuste con su candado y sus rechazos, las retenciones
# que solo informan, los cursos sin instructor y que el instructor vea lo mismo que el admin. Prefijo f6 y se deshace entera
psql_run -f "$here/royalty_taxes_test.sql"
# Eliminar la cuenta propia y el correo de la cuenta (20270209000001_account_erase_guards.sql). Una compra pagada, devuelta
# o en contracargo frena con FR004, un pago en curso con FR003, y lo que ya venció deja eliminar. El cambio de correo se
# frena con la bandera apagada y todo lo demás de auth.users pasa. Va antes de access_devices_test.sql. Prefijo 9e y se
# deshace entera
psql_run -f "$here/account_erase_guards_test.sql"
# Cierre del panel del instructor (20270209000002_instructor_panel_closing.sql). Borrar un borrador que probó el equipo,
# el cuestionario sin tiempo que se escondió a medio intento y la apertura que lo deja enviar, sus permisos y repetirla. La
# transcripción y la duración al cambiar un video van en video_swap_test.sql. Va antes de access_devices_test.sql, que
# prende la regla del dispositivo. Prefijo g4c y se deshace entera
psql_run -f "$here/instructor_panel_closing_test.sql"
# El libro de pagos a instructores (20270210000001_instructor_payouts.sql). El instructor de cada venta, que no se mueve,
# el cierre de cada mes igual a su reporte, los ajustes del mes siguiente, la cuenta borrada de un alumno, los pagos con su
# tope y su anulación, lo que ve el instructor y que el libro solo se agregue. Va antes de access_devices_test.sql.
# Prefijo f8 y se deshace entera
psql_run -f "$here/instructor_payouts_test.sql"
# Arreglos de la auditoría del 28 de diciembre de 2026, topes de profiles y nombres reservados. Prefijo af, se deshace entera
psql_run -f "$here/audit_fixes_test.sql"
# El Calendario con título, hora, color y pendientes (20270215000001_calendar_dates.sql). Que la página anterior siga igual,
# que el instructor solo vea exámenes y de quién, y que aplicarla con fechas guardadas no las cambie. Va antes de
# access_devices_test.sql, que prende la regla del dispositivo. Prefijo 7e y se deshace entera
psql_run -f "$here/calendar_dates_test.sql"
# Actividad por semana del instructor (20270215000002_instructor_activity.sql). Alumnos distintos y compras por semana en la
# hora de México, el estado calibrando, quién la puede leer y que leer no escriba. Va antes de access_devices_test.sql.
# Prefijo wa y se deshace entera
psql_run -f "$here/instructor_activity_test.sql"
# Clases sin video en el editor de curso (20270215000003_instructor_subject_video.sql). has_video por clase, que lo demás
# del árbol no cambie y que no salga ningún id ni ruta. Va antes de access_devices_test.sql. Prefijo hv y se deshace entera
psql_run -f "$here/instructor_subject_video_test.sql"
# La gráfica de ventas con más puntos (20270215000004_sales_series_detail.sql). En qué periodos se parte cada rango, las
# ventas y los alumnos, y que el dinero sea el mismo que en admin_sales_series. Va antes de access_devices_test.sql.
# Prefijo c9 y se deshace entera
psql_run -f "$here/sales_series_detail_test.sql"
# Personas con el estado de cada cuenta (20270215000005_people_directory_state.sql). El estado, los cursos por su nombre, los
# filtros combinados y quién puede leerla. Va antes de access_devices_test.sql. Prefijo pe5 y se deshace entera
psql_run -f "$here/people_directory_state_test.sql"
# Plazo de respuesta de 6 horas por omisión (20270215000007_support_reply_default.sql). El curso sin plazo guardado, lo que
# alguien ya escribió, que se conserva, los topes y los permisos. Va antes de access_devices_test.sql. Prefijo sr y se
# deshace entera
psql_run -f "$here/support_reply_default_test.sql"
# Abrir la app y la tienda sin cargar de más la base (20270216000001_reminder_time_zones.sql y
# 20270216000002_student_read_speed.sql). Que cada persona lea y pueda cambiar lo mismo que con las reglas de antes, en todas las tablas con reglas, y que las zonas horarias contesten igual. Va
# antes de access_devices_test.sql. Prefijo so y se deshace entera
psql_run -f "$here/student_open_speed_test.sql"
# A1. Acceso y dispositivos. Va después de las demás porque prende la regla del código del dispositivo nuevo y
# sin tope de dispositivos (20261231000001), que device_policy_setup.sql cambia para las pruebas anteriores
psql_run -f "$here/access_devices_test.sql"
# Lo que protegen el candado por día del libro de IA y el reclamo de la cola de lotes solo se ve con varias
# conexiones a la vez. Va al final porque deja la cola de lotes sin trabajos pendientes
# shellcheck source=supabase/tests/concurrency.sh
source "$here/concurrency.sh"
run_concurrency_tests
