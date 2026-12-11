// Cargadores por omisión del simulador de parcial. Cada pantalla los recibe por props para probarse sin red. Sin
// servidor configurado devuelven un fallo
import {
  loadExamBlocks,
  loadExamOverview,
  startExam,
  submitExam,
  type ExamAnswers,
  type ExamBlocksResult,
  type ExamOverviewResult,
  type StartExamResult,
  type SubmitExamResult,
} from '@/data/catalog/partialExam';
import { cloudOrLoad } from '@/features/store/loaders';

export type LoadExamBlocksFn = () => Promise<ExamBlocksResult>;
export type LoadExamOverviewFn = (blockId: string) => Promise<ExamOverviewResult>;
export type StartExamFn = (blockId: string, count: number | null) => Promise<StartExamResult>;
export type SubmitExamFn = (attemptId: string, answers: ExamAnswers) => Promise<SubmitExamResult>;

export const defaultLoadExamBlocks: LoadExamBlocksFn = async () => {
  const cloud = await cloudOrLoad();
  return cloud ? loadExamBlocks(cloud) : { ok: false, reason: 'failed' };
};
export const defaultLoadExamOverview: LoadExamOverviewFn = async (blockId) => {
  const cloud = await cloudOrLoad();
  return cloud ? loadExamOverview(cloud, blockId) : { ok: false, reason: 'failed' };
};
export const defaultStartExam: StartExamFn = async (blockId, count) => {
  const cloud = await cloudOrLoad();
  return cloud ? startExam(cloud, blockId, count) : { ok: false, reason: 'failed' };
};
export const defaultSubmitExam: SubmitExamFn = async (attemptId, answers) => {
  const cloud = await cloudOrLoad();
  return cloud ? submitExam(cloud, attemptId, answers) : { ok: false, reason: 'failed' };
};
