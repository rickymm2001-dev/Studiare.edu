# Pruebas del ENARM en pausa

Registro de lo que se apartó de `npm run check` en el bloque F0 (D-152, 4.8 del plan de pregrado). Nada se borró. Cada archivo conserva la ruta que tenía bajo `src`, para volver a ponerlo donde estaba.

## Criterio

- Con audiencia pregrado (la de por defecto) la app esconde el simulador, el examen, el área del médico, el tutor por sesgos, Party y la administración del banco. Las pruebas de esas pantallas buscan lo que ya no existe y fallan por eso, no por un defecto
- Se apartaron solo archivos enteros de esas pantallas. Si una prueba de un archivo compartido era del ENARM, se extrajo ella sola a un archivo nuevo de esta carpeta y el resto se quedó
- Las pruebas que no son del ENARM no se apartaron. Las que fallaban por lentitud de la máquina o por Windows se reportan aparte

## Cómo correrlas

`npm run test:enarm` corre esta carpeta con `VITE_AUDIENCE=enarm` (archivo `vitest.enarm.config.ts`). No forman parte de `npm run check`. Vitest las excluye en `vitest.config.ts`

## Archivos (64)

| Archivo | Qué cubre |
|---|---|
| `app/App.enarm.test.tsx` | Rutas y menú de la app (extraído de src/app/App.test.tsx) |
| `features/exam/ExamReview.english.test.tsx` | Examen completo de 280 preguntas y su revisión |
| `features/exam/ExamReview.test.tsx` | Examen completo de 280 preguntas y su revisión |
| `features/exam/ExamReviewAiGate.test.tsx` | Examen completo de 280 preguntas y su revisión |
| `features/exam/ExamScreen.english.test.tsx` | Examen completo de 280 preguntas y su revisión |
| `features/exam/ExamScreen.test.tsx` | Examen completo de 280 preguntas y su revisión |
| `features/landing/LandingScreen.test.tsx` | Portada de venta del ENARM, con los bloques del creador y de testimonios (G1, la portada de pregrado es otra y tiene su prueba en src) |
| `features/onboarding/OnboardingScreen.test.tsx` | Bienvenida del ENARM, con especialidad, intento y fecha del examen. En pregrado la ruta lleva a las pantallas de acceso (G1) |
| `features/party/CloudParty.test.tsx` | Party |
| `features/physician/AgreementScreen.test.tsx` | Área del médico (banco, editor, borradores, reportes, acuerdo, importación) |
| `features/physician/AiDraftsMarked.test.tsx` | Área del médico (banco, editor, borradores, reportes, acuerdo, importación) |
| `features/physician/AiDraftsScreen.test.tsx` | Área del médico (banco, editor, borradores, reportes, acuerdo, importación) |
| `features/physician/BankImportScreen.test.tsx` | Área del médico (banco, editor, borradores, reportes, acuerdo, importación) |
| `features/physician/QuestionBankScreen.test.tsx` | Área del médico (banco, editor, borradores, reportes, acuerdo, importación) |
| `features/physician/QuestionEditorScreen.english.test.tsx` | Área del médico (banco, editor, borradores, reportes, acuerdo, importación) |
| `features/physician/QuestionEditorScreen.test.tsx` | Área del médico (banco, editor, borradores, reportes, acuerdo, importación) |
| `features/physician/ReportsScreen.distractors.test.tsx` | Área del médico (banco, editor, borradores, reportes, acuerdo, importación) |
| `features/physician/ReportsScreen.test.tsx` | Área del médico (banco, editor, borradores, reportes, acuerdo, importación) |
| `features/shared/LockedPreview.party.test.tsx` | Candado de Party (extraído de src/features/shared/LockedPreview.test.tsx) |
| `features/simulator/AnswerReview.cloud.test.tsx` | Simulador (preguntas, retroalimentación, repaso de respuestas, configuración del simulador) |
| `features/simulator/AnswerReview.english.test.tsx` | Simulador (preguntas, retroalimentación, repaso de respuestas, configuración del simulador) |
| `features/simulator/AnswerReview.test.tsx` | Simulador (preguntas, retroalimentación, repaso de respuestas, configuración del simulador) |
| `features/simulator/FeedbackScreen.english.test.tsx` | Simulador (preguntas, retroalimentación, repaso de respuestas, configuración del simulador) |
| `features/simulator/QuestionScreen.english.test.tsx` | Simulador (preguntas, retroalimentación, repaso de respuestas, configuración del simulador) |
| `features/simulator/QuestionScreen.test.tsx` | Simulador (preguntas, retroalimentación, repaso de respuestas, configuración del simulador) |
| `features/simulator/SimulatorSetupScreen.adaptive.test.tsx` | Simulador (preguntas, retroalimentación, repaso de respuestas, configuración del simulador) |
| `features/simulator/SimulatorSetupScreen.cloud.test.tsx` | Simulador (preguntas, retroalimentación, repaso de respuestas, configuración del simulador) |
| `features/simulator/SimulatorSetupScreen.english.test.tsx` | Simulador (preguntas, retroalimentación, repaso de respuestas, configuración del simulador) |
| `features/tutor/TutorAi.test.tsx` | Tutor por sesgos con IA |
| `features/calendar/CalendarScreen.test.tsx` | Calendario con examen, plan por semanas y simuladores (archivo entero) |
| `features/home/HomeScreen.test.tsx` | Inicio con misiones, planes de pago, Party y preguntas del día (archivo entero) |
| `features/home/missions/Missions.test.tsx` | Misiones de hoy (archivo entero) |
| `features/outlines/OutlinesScreen.test.tsx` | Apuntes con tema del ENARM y propósito ENARM (archivo entero) |
| `features/progress/OfficialScoreCard.test.tsx` | Puntaje oficial del ENARM en Progreso (archivo entero) |
| `features/progress/ProgressScreen.english.test.tsx` | Progreso completo con inglés médico (archivo entero) |
| `features/progress/ProgressScreen.test.tsx` | Progreso por ramas del ENARM (archivo entero) |
| `features/progress/WeekPlanCard.test.tsx` | Plan de la semana con ramas (archivo entero) |
| `features/settings/PrivacySection.test.tsx` | Privacidad con el puntaje oficial (archivo entero) |
| `features/settings/SettingsScreen.test.tsx` | Ajustes con especialidad, intento y fecha del ENARM (archivo entero) |
| `app/App.misiones.test.tsx` | Inicio con más de 100 repasos y misiones (extraído de src/app/App.test.tsx) |
| `features/profile/accountView.enarm.test.ts` | Filas de Perfil con situación, intento y especialidad (extraído de src/features/profile/accountView.test.ts) |
| `features/party/PartyWidget.test.tsx` | Widget de Party en Inicio, que en pregrado no se muestra (archivo entero, apartado al integrar G1) |
| `features/billing/SubscriptionScreen.portada.test.tsx` | Planes y prueba gratis en la portada del ENARM (extraído de src/features/billing/SubscriptionScreen.test.tsx) |
| `features/legal/legalDocs.enarm.test.ts` | Textos legales del ENARM (aviso, términos, precios, Fundador y encuesta), apartados en G2. Leen la copia src/i18n/legalDocs.enarm.ts y docs/legal/enarm-en-pausa. La parte de mecanismo (fillLegal) sigue en src/features/legal/fillLegal.test.ts |
| `features/shared/LockedPreview.apuntes.test.tsx` | Candado de Apuntes por plan Gratis y su medición paywall_viewed. En pregrado Apuntes abre con un curso activo (C2, ToolsGate), así que esto es de la construcción ENARM (archivo entero, apartado al integrar C2) |
| `features/survey/SurveyScreen.test.tsx` | Pantalla de la encuesta de los primeros días, que es del ENARM. En pregrado su dirección lleva a Inicio (archivo entero, apartado al juntar los paneles) |
| `features/survey/SurveyPrivacyLine.test.tsx` | Línea de la encuesta en Configuración, Privacidad, que en pregrado no se muestra (archivo entero, apartado al juntar los paneles) |
| `app/layout/SurveyNoticeLauncher.test.tsx` | Lanzador de la franja de la encuesta, que en pregrado nunca sale. Lo de pregrado está en src/features/survey/pregradoSurvey.test.tsx (archivo entero, apartado al juntar los paneles) |
| `features/decks/ImportExport.enarm.test.tsx` | Candado de Subir mazos, que lleva a la suscripción y a la prueba gratis, y su vista previa en Gratis (extraído de src/features/decks/ImportExport.test.tsx. La vista previa se apartó al abrir Subir mazos con un curso activo en pregrado) |
| `features/decks/DecksScreen.test.tsx` | Mazos precargados por especialidad y su candado según el plan. En pregrado la lista no sale (archivo entero, apartado al juntar los paneles) |
| `features/decks/DecksScreen.cloud.test.tsx` | Catálogo de mazos de la nube, que en pregrado no sale (archivo entero, apartado al juntar los paneles) |
| `features/decks/DecksScreen.vocabulary.test.tsx` | Vocabulario de MedlinePlus en la lista de mazos precargados (archivo entero, apartado al juntar los paneles) |
| `features/decks/DecksScreen.vocabulary.cloud.test.tsx` | Vocabulario de MedlinePlus en el catálogo de la nube (archivo entero, apartado al juntar los paneles) |
| `features/admin/AdminSettingsScreen.test.tsx` | Configuración de plataforma del ENARM, umbrales, pesos y modelos (archivo entero, apartado al juntar los paneles) |
| `features/admin/AiCostsCloud.test.tsx` | Costos de IA con la nube (archivo entero, apartado al juntar los paneles) |
| `features/admin/AiCostsScreen.test.tsx` | Costos de IA (archivo entero, apartado al juntar los paneles) |
| `features/admin/BillingAdminScreen.test.tsx` | Pagos de las suscripciones del ENARM. En pregrado las facturas viven en Ventas (archivo entero, apartado al juntar los paneles) |
| `features/review/ReviewScreen.load.enarm.test.tsx` | Aviso de una función cerrada en el plan, con su enlace a la suscripción (extraído de src/features/review/ReviewScreen.load.test.tsx) |
| `features/billing/CloudBilling.enarm.test.tsx` | Pantalla Suscripción con la cuenta en la nube. En pregrado /suscripcion lleva a Mis compras (extraído de src/features/billing/CloudBilling.test.tsx, donde se quedan las tarjetas sueltas) |
| `features/billing/SubscriptionScreen.test.tsx` | Tabla de planes de Suscripción (archivo entero, apartado al juntar los paneles) |
| `features/explore/CardSearchScreen.test.tsx` | Buscar tarjetas con un mazo precargado que se sigue. En pregrado solo hay mazos propios y su prueba está en src |
| `features/review/TodayPlanCard.enarm.test.tsx` | Plan de hoy con las preguntas del simulador y los minutos del plan por semanas (extraído de src/features/review/TodayPlanCard.test.tsx) |
| `features/review/ReviewSetup.topics.test.tsx` | Ramas y temas de cada mazo precargado en Repasar |
| `features/party/AchievementShare.test.tsx` | Comparte tu semana, que vive en Party y lleva la racha (archivo entero, apartado al juntar los paneles) |
| `features/review/ReviewScreen.cause.enarm.test.tsx` | Paso ¿por qué fallaste? después de Otra vez, con las causas del ENARM y su atajo de teclado. En pregrado ese paso no sale (extraído de src/features/review/ReviewScreen.test.tsx) |
| `features/review/ReviewScreen.session.enarm.test.tsx` | La sesión de repaso dentro de Repasar, con Esta sesión, contadores, Acciones y Pomodoro (extraído de src/features/review) |
