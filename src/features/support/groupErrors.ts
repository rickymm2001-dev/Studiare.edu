// El texto de cada fallo al armar o entrar a un grupo de estudio
import type { GroupFailure } from '@/data/catalog/courseSupport';
import { supportLaneText } from '@/i18n/lanes/support';

const errors = supportLaneText.mine.errors;

export function groupErrorText(reason: GroupFailure, threshold: number): string {
  if (reason === 'needs_more') return errors.needs_more(threshold);
  return errors[reason];
}
