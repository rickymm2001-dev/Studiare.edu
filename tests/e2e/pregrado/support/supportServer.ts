// Respuestas simuladas del seguimiento por WhatsApp y Meet (número y enlaces de prueba), para las capturas de pregrado.
// Son las mismas que usa courseSupport.spec.ts
import type { Page } from '@playwright/test';
import { FAKE_SUPABASE_URL } from '../../support/fakeSupabaseConfig';
import { IDS } from './courseWorld';

const PHONE = '+520000000000';
const MEET = 'https://meet.google.com/aaa-bbbb-ccc';

export const publicRow = {
  active: true,
  reply_hours_min: 4,
  reply_hours_max: 6,
  service_hours: 'de 8 a 22 h',
  live_threshold_pct: 50,
  has_live: true,
  group_max: 8,
  instructor_name: 'Instructora de prueba',
  instructor_credential: 'Médica de prueba en Medicina Interna',
  live_weekday: 4,
  live_time: '20:00',
  live_minutes: 60,
};

export function mineRow(group: boolean) {
  return {
    subject_id: IDS.subjectOne,
    subject_slug: 'materia-uno',
    subject_title: 'Materia de prueba Uno',
    instructor_name: 'Instructora de prueba',
    instructor_credential: null,
    coverage_pct: 100,
    live_threshold_pct: 50,
    tier: 'group',
    whatsapp_e164: PHONE,
    reply_hours_min: 4,
    reply_hours_max: 6,
    service_hours: 'de 8 a 22 h',
    live_url: MEET,
    live_weekday: 4,
    live_time: '20:00',
    live_minutes: 60,
    group_max: 8,
    group_id: group ? '00000099-0000-4000-8000-000000000001' : null,
    group_name: group ? 'Los de prueba' : null,
    group_code: group ? 'ABCD2345' : null,
    group_live_url: group ? MEET : null,
    group_live_weekday: group ? 4 : null,
    group_live_time: group ? '20:00' : null,
    group_live_minutes: group ? 60 : null,
    group_members: group ? ['Alumna Prueba', 'Amigo de prueba'] : null,
    group_is_mine: group,
  };
}

export async function routeSupport(page: Page, state: { group: boolean }) {
  const json = (body: unknown) => ({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/public_course_support*`, (route) =>
    route.fulfill(json([publicRow])),
  );
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/my_course_support*`, (route) =>
    route.fulfill(json([mineRow(state.group)])),
  );
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/create_study_group*`, (route) => {
    state.group = true;
    return route.fulfill(json('ABCD2345'));
  });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/study_group_preview*`, (route) =>
    route.fulfill(
      json([
        {
          group_name: 'Los de prueba',
          subject_id: IDS.subjectOne,
          subject_slug: 'materia-uno',
          subject_title: 'Materia de prueba Uno',
          members: 2,
          group_max: 8,
          live_threshold_pct: 50,
          my_coverage_pct: 100,
          already_member: false,
          full_group: false,
        },
      ]),
    ),
  );
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/join_study_group*`, (route) =>
    route.fulfill(json(IDS.subjectOne)),
  );
}
