# Pruebas del ENARM en pausa

Registro de lo que se apartó de `npm run check` en el bloque F0 (D-152, 4.8 del plan de pregrado). Nada se borró. Cada archivo conserva la ruta que tenía bajo `src`, para volver a ponerlo donde estaba.

## Criterio

- Con audiencia pregrado (la de por defecto) la app esconde el simulador, el examen, el área del médico, el tutor por sesgos, Party y la administración del banco. Las pruebas de esas pantallas buscan lo que ya no existe y fallan por eso, no por un defecto
- Se apartaron solo archivos enteros de esas pantallas. Si una prueba de un archivo compartido era del ENARM, se extrajo ella sola a un archivo nuevo de esta carpeta y el resto se quedó
- Las pruebas que no son del ENARM no se apartaron. Las que fallaban por lentitud de la máquina o por Windows se reportan aparte

## Cómo correrlas

`npm run test:enarm` corre esta carpeta con `VITE_AUDIENCE=enarm` (archivo `vitest.enarm.config.ts`). No forman parte de `npm run check`. Vitest las excluye en `vitest.config.ts`

## Archivos (44)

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
