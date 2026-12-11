// El texto de una falla del servidor al editar el blog. Un hint conocido explica qué corregir
import type { BlogAdminResult } from '@/data/blog/blogApi';
import { blogLaneText } from '@/i18n/lanes/blog';

const copy = blogLaneText.admin;

export function blogFailureText(result: Extract<BlogAdminResult<unknown>, { ok: false }>): string {
  if (result.reason === 'invalid') {
    if (result.hint) return copy.hints[result.hint];
    return result.message ?? copy.failed.invalid;
  }
  if (result.reason === 'not_admin' || result.reason === 'no_session') return copy.failed.denied;
  return copy.failed[result.reason];
}
