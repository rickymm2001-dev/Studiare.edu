# Pruebas del ENARM en pausa

Registro de lo que se apartó de `npm run check` en el bloque F0 (D-152, 4.8 del plan de pregrado). Nada se borró. Cada archivo conserva la ruta que tenía bajo `src`, para volver a ponerlo donde estaba.

## Criterio

- Con audiencia pregrado (la de por defecto) la app esconde el simulador, el examen, el área del médico, el tutor por sesgos, Party y la administración del banco. Las pruebas de esas pantallas buscan lo que ya no existe y fallan por eso, no por un defecto
- Se apartaron solo archivos enteros de esas pantallas. Si una prueba de un archivo compartido era del ENARM, se extrajo ella sola a un archivo nuevo de esta carpeta y el resto se quedó
- Las pruebas que no son del ENARM no se apartaron. Las que fallaban por lentitud de la máquina o por Windows se reportan aparte

## Cómo correrlas

`npm run test:enarm` corre esta carpeta con `VITE_AUDIENCE=enarm` (archivo `vitest.enarm.config.ts`). No forman parte de `npm run check`. Vitest las excluye en `vitest.config.ts`

## Archivos (28)

| Archivo | Qué cubre |
|---|---|
| `app/App.enarm.test.tsx` | Rutas y menú de la app (extraído de src/app/App.test.tsx) |
| `features/exam/ExamReview.english.test.tsx` | Examen completo de 280 preguntas y su revisión |
| `features/exam/ExamReview.test.tsx` | Examen completo de 280 preguntas y su revisión |
| `features/exam/ExamReviewAiGate.test.tsx` | Examen completo de 280 preguntas y su revisión |
| `features/exam/ExamScreen.english.test.tsx` | Examen completo de 280 preguntas y su revisión |
| `features/exam/ExamScreen.test.tsx` | Examen completo de 280 preguntas y su revisión |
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
| `features/legal/legalDocs.enarm.test.ts` | Textos legales del ENARM (aviso, términos, precios, Fundador y encuesta), apartados en G2. Leen la copia src/i18n/legalDocs.enarm.ts y docs/legal/enarm-en-pausa. La parte de mecanismo (fillLegal) sigue en src/features/legal/fillLegal.test.ts |
