import type { CourseAdminResult } from '@/data/admin/courses/courseAdminApi';
import { askSecondFactor } from '@/features/physician/secondFactor';
import { failureOf, failureText } from '../courseAdminState';

/** El texto de una acción que falló. Si falta el segundo factor, además lo pide */
export function actionError(result: Extract<CourseAdminResult<unknown>, { ok: false }>): string {
  if (result.reason === 'not_admin') askSecondFactor();
  return failureText(failureOf(result));
}
