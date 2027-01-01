// La política de precarga ligera de pregrado (scripts/precache-policy.ts). Revisa las rutas de origen que se apartan
// contra una lista de módulos de ejemplo, el recorrido del grafo con un build inventado, los nombres de fuentes
// reales contra el patrón que usa vite.config.ts y la lectura del manifiesto de sw.js
import { matchesGlob } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  OFF_FIRST_VISIT_FONTS,
  isOffFirstVisitRoot,
  precacheExclusions,
  withoutExcluded,
  type ChunkNode,
} from './precache-policy.ts';
import { precacheEntriesOf } from './precache-report.ts';

const chunk = (
  fileName: string,
  facade: string | null,
  parts: Partial<ChunkNode> = {},
): ChunkNode => ({
  fileName,
  imports: [],
  dynamicImports: [],
  facadeModuleId: facade,
  ...parts,
});

describe('qué código de origen se aparta de la precarga', () => {
  const apart = [
    '/repo/src/features/admin/AdminUsersScreen.tsx',
    '/repo/src/features/admin/people/PeopleScreen.tsx',
    '/repo/src/features/instructor/LessonEditorScreen.tsx',
    '/repo/src/features/blog/BlogAdminScreen.tsx',
    '/repo/src/features/blog/BlogListScreen.tsx',
    '/repo/src/features/landing/EnarmLandingScreen.tsx',
    '/repo/src/features/invite/InviteScreen.tsx',
    '/repo/src/features/physician/QuestionBankScreen.tsx',
    '/repo/src/features/simulator/SimulatorSetupScreen.tsx',
    '/repo/src/features/exam/ExamScreen.tsx',
    '/repo/src/features/tutor/TutorScreen.tsx',
    '/repo/src/features/party/PartyScreen.tsx',
    '/repo/src/demo/content/bank.ts',
    '/repo/src/features/access/MfaCard.tsx',
    '/repo/src/features/alumniReviews/AlumniSurveyScreen.tsx',
    '/repo/src/features/alumniReviews/AlumniPrototypeScreen.tsx',
    // Solo salen con una bandera apagada y piden la nube para empezar
    '/repo/src/features/partialExam/ExamScreen.tsx',
    '/repo/src/features/partialExam/ExamIndexScreen.tsx',
    '/repo/src/features/fileCards/FileCardsScreen.tsx',
    '/repo/src/features/lesson/LessonTranscriptPanel.tsx',
    // En Windows las rutas traen diagonal invertida
    'C:\\repo\\src\\features\\admin\\AiCostsScreen.tsx',
  ];
  const kept = [
    '/repo/src/features/home/HomeScreen.tsx',
    '/repo/src/features/progress/ProgressScreen.tsx',
    '/repo/src/features/review/ReviewScreen.tsx',
    // Se prende desde el servidor y sin volver a construir, así que va siempre
    '/repo/src/features/review/hub/StudyHubScreen.tsx',
    '/repo/src/features/decks/DecksScreen.tsx',
    '/repo/src/features/explore/CardSearchScreen.tsx',
    '/repo/src/features/outlines/OutlinesScreen.tsx',
    '/repo/src/features/outlines/OutlineEditor.tsx',
    '/repo/src/features/calendar/CalendarScreen.tsx',
    '/repo/src/features/settings/SettingsScreen.tsx',
    '/repo/src/features/billing/SubscriptionScreen.tsx',
    '/repo/src/features/store/LessonScreen.tsx',
    '/repo/src/features/store/MyCoursesScreen.tsx',
    '/repo/src/features/quiz/QuizScreen.tsx',
    '/repo/src/features/lesson/LessonPractice.tsx',
    '/repo/src/features/alumniReviews/AlumniReviews.tsx',
    '/repo/src/features/catalog/CatalogScreen.tsx',
    '/repo/src/features/cart/CartScreen.tsx',
    '/repo/src/features/legal/LegalScreen.tsx',
    '/repo/src/features/invite/InviteLanding.tsx',
    // instructors, en plural, es la ficha pública del instructor que ve el alumno
    '/repo/src/features/instructors/InstructorProfileScreen.tsx',
    '/repo/src/features/landing/LandingScreen.tsx',
    '/repo/src/demo/content/decks/index.ts',
    '/repo/src/data/bank/localSource.ts',
  ];

  it.each(apart)('aparta %s', (id) => {
    expect(isOffFirstVisitRoot(chunk('assets/x.js', id))).toBe(true);
  });

  it.each(kept)('conserva %s', (id) => {
    expect(isOffFirstVisitRoot(chunk('assets/x.js', id))).toBe(false);
  });

  it('un chunk sin módulo que le dé nombre nunca es raíz', () => {
    expect(isOffFirstVisitRoot(chunk('assets/shared.js', null))).toBe(false);
  });
});

describe('qué archivos salen de la precarga', () => {
  // Un build inventado con la forma del real. La entrada carga el enrutador, que importa cada pantalla de forma dinámica
  const graph: ChunkNode[] = [
    chunk('assets/index.js', '/repo/src/main.tsx', {
      isEntry: true,
      imports: ['assets/react.js'],
      dynamicImports: [
        'assets/HomeScreen.js',
        'assets/AdminUsersScreen.js',
        'assets/TutorScreen.js',
      ],
    }),
    chunk('assets/react.js', null),
    chunk('assets/HomeScreen.js', '/repo/src/features/home/HomeScreen.tsx', {
      imports: ['assets/shared.js'],
      css: ['assets/HomeScreen.css'],
      dynamicImports: ['assets/bank.js'],
    }),
    chunk('assets/AdminUsersScreen.js', '/repo/src/features/admin/AdminUsersScreen.tsx', {
      imports: ['assets/shared.js', 'assets/adminOnly.js'],
      css: ['assets/AdminUsersScreen.css', 'assets/HomeScreen.css'],
      dynamicImports: ['assets/bank.js'],
    }),
    chunk('assets/TutorScreen.js', '/repo/src/features/tutor/TutorScreen.tsx', {
      imports: ['assets/tutorOnly.js', 'assets/shared.js'],
    }),
    // Lo comparten una pantalla del alumno y una apartada. Se queda
    chunk('assets/shared.js', null),
    chunk('assets/adminOnly.js', null, { dynamicImports: ['assets/adminLater.js'] }),
    chunk('assets/adminLater.js', null),
    chunk('assets/tutorOnly.js', null),
    // El banco de demostración lo pide con import dinámico una pantalla del alumno. Se aparta de todos modos
    chunk('assets/bank.js', '/repo/src/demo/content/bank.ts', { imports: ['assets/bankData.js'] }),
    chunk('assets/bankData.js', null),
  ];

  const result = precacheExclusions(graph);

  it('saca lo que solo alcanzan las pantallas apartadas, también lo que cargan después', () => {
    expect([...result.files].sort()).toEqual([
      'assets/AdminUsersScreen.js',
      'assets/TutorScreen.js',
      'assets/adminLater.js',
      'assets/adminOnly.js',
      'assets/bank.js',
      'assets/bankData.js',
      'assets/tutorOnly.js',
    ]);
  });

  it('deja lo compartido con una pantalla del alumno y lo que ella necesita', () => {
    for (const file of [
      'assets/index.js',
      'assets/react.js',
      'assets/HomeScreen.js',
      'assets/shared.js',
    ])
      expect(result.files.has(file), file).toBe(false);
  });

  it('con los estilos pasa igual, solo salen los que nadie del alumno usa', () => {
    expect([...result.css]).toEqual(['assets/AdminUsersScreen.css']);
  });

  it('una importación estática desde lo del alumno mantiene el archivo aunque venga de una raíz apartada', () => {
    const withStatic: ChunkNode[] = [
      chunk('assets/index.js', null, { isEntry: true, imports: ['assets/AdminArea.js'] }),
      chunk('assets/AdminArea.js', '/repo/src/features/admin/AdminArea.tsx'),
    ];
    expect(precacheExclusions(withStatic).files.size).toBe(0);
  });

  it('quita de la lista de Workbox solo lo que sale y no toca index.html ni los iconos', () => {
    const entries = [
      { url: 'index.html' },
      { url: 'pwa-192x192.png' },
      { url: 'assets/HomeScreen.js' },
      { url: 'assets/AdminUsersScreen.js' },
      { url: 'assets/AdminUsersScreen.css' },
    ];
    expect(withoutExcluded(entries, result).map((entry) => entry.url)).toEqual([
      'index.html',
      'pwa-192x192.png',
      'assets/HomeScreen.js',
    ]);
  });
});

describe('las fuentes que no se precargan', () => {
  const dropped = [
    'assets/inter-cyrillic-wght-normal-DqGufNeO.woff2',
    'assets/inter-cyrillic-ext-wght-normal-BOeWTOD4.woff2',
    'assets/inter-greek-wght-normal-CkhJZR-_.woff2',
    'assets/inter-greek-ext-wght-normal-DlzME5K_.woff2',
    'assets/inter-vietnamese-wght-normal-CBcvBZtf.woff2',
    'assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2',
    'assets/source-serif-4-cyrillic-ext-wght-normal-cHuGMAiY.woff2',
    'assets/lexend-vietnamese-wght-normal-RvljkFvg.woff2',
    'assets/atkinson-hyperlegible-latin-ext-400-normal-DRk46D-x.woff2',
  ];
  const kept = [
    'assets/inter-latin-wght-normal-Dx4kXJAl.woff2',
    'assets/source-serif-4-latin-wght-normal-D9elroTD.woff2',
    'assets/lexend-latin-wght-normal-ci0D1wrL.woff2',
    'assets/atkinson-hyperlegible-latin-400-normal-BrHNak5F.woff2',
    'assets/atkinson-hyperlegible-latin-700-normal-GZI4o3u0.woff2',
  ];

  it.each(dropped)('%s sale', (file) => {
    expect(matchesGlob(file, OFF_FIRST_VISIT_FONTS)).toBe(true);
  });

  it.each(kept)('%s se queda, porque el español entero cabe en latin', (file) => {
    expect(matchesGlob(file, OFF_FIRST_VISIT_FONTS)).toBe(false);
  });
});

describe('la lectura del manifiesto de sw.js', () => {
  it('saca las rutas de precacheAndRoute y no las de otras partes del archivo', () => {
    const sw =
      'define(["./workbox-1"],function(e){e.precacheAndRoute([{url:"index.html",revision:"a"},' +
      '{url:"assets/x-AAAAAAAA.js",revision:null}],{});e.registerRoute(new RegExp("assets/other.js"))})';
    expect(precacheEntriesOf(sw)).toEqual(['index.html', 'assets/x-AAAAAAAA.js']);
  });
});
