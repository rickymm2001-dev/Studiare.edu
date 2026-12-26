import 'fake-indexeddb/auto';
import { afterEach, expect, it } from 'vitest';
import { courseExportUnavailable, type CourseCloudExport } from '../cloud/accountExport';
import type { ReminderPrefs } from '../cloud/engagementContracts';
import type { MySurveyResponse } from '../cloud/survey';
import { makeUser, newId, testApi } from '../testing/fixtures';
import { EXPORT_FORMAT_VERSION, exportUserData } from './exportData';
import { createOutline, saveOutline } from './outlines';

const disposers: (() => Promise<void>)[] = [];
afterEach(async () => {
  await Promise.all(disposers.splice(0).map((dispose) => dispose()));
});

it('exporta lo que el alumno creó y nada de lo de otra persona', async () => {
  const api = testApi('real');
  disposers.push(api.dispose);
  const user = makeUser();
  const other = makeUser();
  await api.repos.users.put(user);
  const mine = await createOutline(api, user, { title: 'Mío' });
  await saveOutline(api, user, {
    outlineId: mine.id,
    nodes: [{ id: newId(), text: 'A >> B', children: [] }],
  });
  const theirs = await createOutline(api, other, { title: 'De otra persona' });
  await saveOutline(api, other, {
    outlineId: theirs.id,
    nodes: [{ id: newId(), text: 'C >> D', children: [] }],
  });

  const data = await exportUserData(api.repos, user.id);
  expect(data.format).toBe('enarm-prototipo-export-v2');
  expect(data.content.outlines.map((page) => page.title)).toEqual(['Mío']);
  expect(data.content.notes).toHaveLength(1);
  expect(data.content.cards).toHaveLength(1);
  // El mazo raíz Apuntes y el del apunte
  expect(data.content.decks.map((deck) => deck.name).sort()).toEqual(['Apuntes', 'Mío']);
  expect(JSON.stringify(data)).not.toContain('De otra persona');
});

it('incluye lo de Party que vive solo en la nube, y sin la nube el archivo sale igual', async () => {
  const api = testApi('real');
  disposers.push(api.dispose);
  const user = makeUser();
  await api.repos.users.put(user);

  // Sin la nube conectada no hay nada de Party en la nube
  expect((await exportUserData(api.repos, user.id)).partyCloud).toBeNull();
  expect(
    (await exportUserData(api.repos, user.id, { partyCloud: () => Promise.resolve(null) }))
      .partyCloud,
  ).toBeNull();

  // Con la nube, las filas propias de Party
  const data = {
    memberships: [
      {
        groupId: '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
        groupName: 'Guardia',
        isOwner: true,
        joinedAt: '2026-10-12T15:00:00.000+00:00',
        leftAt: null,
      },
    ],
    weeklyXp: [],
    challengeContributions: [],
    challengesCreated: [],
    duels: [],
  };
  const included = await exportUserData(api.repos, user.id, {
    partyCloud: () => Promise.resolve({ status: 'included', data }),
  });
  expect(included.partyCloud).toEqual({ status: 'included', data });
  expect(included.user?.id).toBe(user.id);

  // Si la nube falla, el resto del archivo sale y dice por qué falta Party
  const failed = await exportUserData(api.repos, user.id, {
    partyCloud: () => Promise.reject(new Error('sin red')),
  });
  expect(failed.partyCloud).toEqual({ status: 'unavailable', reason: 'network' });
  expect(failed.user?.id).toBe(user.id);
});

it('incluye los recordatorios por correo de la nube, y sin la nube o si falla el archivo sale igual', async () => {
  const api = testApi('real');
  disposers.push(api.dispose);
  const user = makeUser();
  await api.repos.users.put(user);

  // Sin la nube conectada no hay recordatorios que pedir
  expect((await exportUserData(api.repos, user.id)).remindersCloud).toBeNull();

  const prefs: ReminderPrefs = {
    available: true,
    enabled: true,
    hour: 20,
    days: [1, 2, 3, 4, 5],
    frequency: 'weekdays',
    onlyWhenDue: true,
    timeZone: 'America/Merida',
    unsubscribed: false,
  };
  const included = await exportUserData(api.repos, user.id, {
    remindersCloud: () => Promise.resolve({ status: 'included', data: prefs }),
  });
  expect(included.remindersCloud).toEqual({ status: 'included', data: prefs });
  // Ni la ficha de baja ni el correo viajan en el archivo
  expect(JSON.stringify(included)).not.toMatch(/unsubscribe_token|@/);

  // Si la nube falla, el resto del archivo sale y dice que no se pudieron leer
  const failed = await exportUserData(api.repos, user.id, {
    remindersCloud: () => Promise.reject(new Error('sin red')),
  });
  expect(failed.remindersCloud).toEqual({ status: 'unavailable' });
  expect(failed.user?.id).toBe(user.id);
});

it('incluye la respuesta a la encuesta de los primeros días con su código, sin cuenta, correo ni fecha de cuenta (B18)', async () => {
  const api = testApi('real');
  disposers.push(api.dispose);
  const user = makeUser();
  await api.repos.users.put(user);

  // Sin la nube conectada no hay encuesta que pedir
  expect((await exportUserData(api.repos, user.id)).surveyCloud).toBeNull();

  const mine: MySurveyResponse = {
    surveyId: 'first-week-v1',
    code: 'R1A2B3C',
    daysSinceSignup: 8,
    answers: {
      days_used: 'd5_6',
      used: ['review', 'practice'],
      clarity: 4,
      ease: 5,
      useful: 4,
      blockers: ['slow'],
      recommend: 'yes',
    },
    comment: 'Me costó ubicar Simular',
    answeredAt: '2026-11-02T10:00:00Z',
  };
  const included = await exportUserData(api.repos, user.id, {
    surveyCloud: () => Promise.resolve({ status: 'included', data: mine }),
  });
  expect(included.surveyCloud).toEqual({ status: 'included', data: mine });
  expect(JSON.stringify(included.surveyCloud)).not.toMatch(/@|user_id/);

  // Quien no la contestó la ve incluida y vacía, y no como algo que falló
  const empty = await exportUserData(api.repos, user.id, {
    surveyCloud: () => Promise.resolve({ status: 'included', data: null }),
  });
  expect(empty.surveyCloud).toEqual({ status: 'included', data: null });

  // Si la nube falla, el resto del archivo sale y dice que no se pudo leer
  const failed = await exportUserData(api.repos, user.id, {
    surveyCloud: () => Promise.reject(new Error('sin red')),
  });
  expect(failed.surveyCloud).toEqual({ status: 'unavailable' });
  expect(failed.user?.id).toBe(user.id);
});

const COURSE_DATA: CourseCloudExport = {
  orders: {
    status: 'included',
    data: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        productId: '66666666-6666-4666-8666-666666666666',
        kind: 'block',
        title: 'Bioquímica 1',
        listPriceMxn: 100,
        creditsAppliedMxn: 0,
        chargedMxn: 100,
        method: 'card',
        status: 'paid',
        createdAt: '2027-01-12T10:00:00+00:00',
        paidAt: '2027-01-12T10:01:00+00:00',
        expiresAt: null,
      },
    ],
  },
  access: { status: 'included', data: [] },
  lessonProgress: { status: 'included', data: [] },
  quizAttempts: {
    status: 'included',
    data: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        quizId: '33333333-3333-4333-8333-333333333333',
        submittedAt: '2027-01-14T10:00:00+00:00',
        elapsedSeconds: 300,
        late: false,
        score: 80,
        correctCount: 8,
        gradedCount: 10,
        openCount: 0,
      },
    ],
  },
  studentDates: { status: 'included', data: [] },
  seenMarks: { status: 'included', data: [{ lessonId: '22222222-2222-4222-8222-222222222222' }] },
};

it('incluye compras, accesos, avance de clases e intentos de cuestionario, y sube la versión sin renombrar el formato', async () => {
  const api = testApi('real');
  disposers.push(api.dispose);
  const user = makeUser();
  await api.repos.users.put(user);

  const data = await exportUserData(api.repos, user.id, {
    courseCloud: () => Promise.resolve(COURSE_DATA),
  });
  // El identificador guardado con enarm no se renombra. La versión nueva va en su propio campo
  expect(data.format).toBe('enarm-prototipo-export-v2');
  expect(data.formatVersion).toBe(EXPORT_FORMAT_VERSION);
  expect(data.formatVersion).toBe(3);
  expect(data.courseCloud).toEqual(COURSE_DATA);
  expect(data.cloudData).toEqual({ status: 'complete', missing: [] });
  // De los intentos solo fecha, tiempo, calificación y conteos
  expect(JSON.stringify(data.courseCloud)).not.toMatch(/answers|results/);
});

it('dice qué parte de la nube faltó, y si la nube falla del todo el archivo sale con lo local', async () => {
  const api = testApi('real');
  disposers.push(api.dispose);
  const user = makeUser();
  await api.repos.users.put(user);

  const partial = await exportUserData(api.repos, user.id, {
    courseCloud: () =>
      Promise.resolve({ ...COURSE_DATA, orders: { status: 'unavailable', reason: 'device' } }),
    remindersCloud: () => Promise.resolve({ status: 'unavailable' }),
  });
  expect(partial.cloudData).toEqual({
    status: 'partial',
    missing: ['remindersCloud', 'courseCloud.orders'],
  });

  const failed = await exportUserData(api.repos, user.id, {
    courseCloud: () => Promise.reject(new Error('sin red')),
  });
  expect(failed.courseCloud).toEqual(courseExportUnavailable('network'));
  expect(failed.cloudData.status).toBe('partial');
  expect(failed.cloudData.missing).toEqual([
    'courseCloud.orders',
    'courseCloud.access',
    'courseCloud.lessonProgress',
    'courseCloud.quizAttempts',
    'courseCloud.studentDates',
    'courseCloud.seenMarks',
  ]);
  expect(failed.user?.id).toBe(user.id);
});

it('sin conexión no le pide nada a la nube, exporta lo local y lo dice', async () => {
  const api = testApi('real');
  disposers.push(api.dispose);
  const user = makeUser();
  await api.repos.users.put(user);
  const mine = await createOutline(api, user, { title: 'Mío' });

  let asked = 0;
  const ask =
    <T>(value: T) =>
    () => {
      asked += 1;
      return Promise.resolve(value);
    };
  const data = await exportUserData(api.repos, user.id, {
    offline: true,
    courseCloud: ask(COURSE_DATA),
    partyCloud: ask(null),
    remindersCloud: ask(null),
    surveyCloud: ask(null),
  });
  expect(asked).toBe(0);
  expect(data.cloudData).toEqual({ status: 'offline', missing: [] });
  expect(data.courseCloud).toBeNull();
  expect(data.content.outlines.map((page) => page.id)).toEqual([mine.id]);

  // Sin cuenta en la nube tampoco hay nada que pedir, y el archivo dice que solo trae lo de este dispositivo
  expect((await exportUserData(api.repos, user.id)).cloudData).toEqual({
    status: 'not_connected',
    missing: [],
  });
});
