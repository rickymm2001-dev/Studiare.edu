// Direcciones del simulador de parcial, armadas con las plantillas del carril exam
import { examLaneText } from '@/i18n/lanes/exam';

export const examIndexPath = examLaneText.paths.index;
export const examBlockPath = (blockId: string) =>
  examLaneText.paths.block.replace(':blockId', encodeURIComponent(blockId));
