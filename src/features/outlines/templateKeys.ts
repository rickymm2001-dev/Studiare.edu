// Las plantillas de un apunte nuevo. El caso clínico es del ENARM y en pregrado no se ofrece
import { isPregradoBuild } from '@/config/audience';

export type TemplateKey = 'blank' | 'class' | 'clinicalCase' | 'topicSummary';

const TEMPLATES: readonly TemplateKey[] = ['blank', 'class', 'clinicalCase', 'topicSummary'];

export const templateKeys = (pregrado: boolean = isPregradoBuild()): readonly TemplateKey[] =>
  pregrado ? TEMPLATES.filter((key) => key !== 'clinicalCase') : TEMPLATES;
