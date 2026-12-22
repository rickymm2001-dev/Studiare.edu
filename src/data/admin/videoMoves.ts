// La mudanza de los videos de YouTube a Bunny, para el admin (migración 20270202000001_video_swap_when_ready.sql). La
// lista de todos los videos y en qué va cada uno, la subida de un archivo y lo que se hace con él. Son los mismos pasos
// del panel del instructor. La lista nunca trae ids de video ni enlaces de YouTube. Nada lanza
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { loadCloud } from '@/data/cloud/client';
import { instructorApi } from '@/data/instructor/api';
import type { InstructorApi } from '@/data/instructor/api';
import { failureOf, type OpeningResult } from './openingTools';

const RowSchema = z.object({
  job_id: z.string().nullable(),
  lesson_id: z.string().min(1),
  subject_title: z.string(),
  block_title: z.string(),
  lesson_title: z.string(),
  lesson_status: z.string(),
  part: z.number().int(),
  duration_seconds: z.number().nullable(),
  source: z.enum(['bunny', 'youtube']),
  job_status: z.enum(['processing', 'review', 'live', 'failed', 'reverted']).nullable(),
  expected_seconds: z.number().nullable(),
  measured_seconds: z.number().nullable(),
  can_restore: z.boolean(),
  can_youtube: z.boolean(),
  lesson_seconds: z.number().nullable(),
});

export interface VideoMove {
  /** De cuál subida habla job. null si nunca se ha subido nada */
  jobId: string | null;
  lessonId: string;
  part: number;
  subjectTitle: string;
  blockTitle: string;
  lessonTitle: string;
  published: boolean;
  durationSeconds: number | null;
  /** De dónde se ve hoy */
  source: 'bunny' | 'youtube';
  /** Lo último que se subió para esta parte. null si nunca se ha subido nada */
  job: 'processing' | 'review' | 'live' | 'failed' | 'reverted' | null;
  expectedSeconds: number | null;
  measuredSeconds: number | null;
  /** Hay un video de Bunny anterior al que se ve */
  canRestore: boolean;
  /** Se ve desde Bunny y conserva el de YouTube */
  canYoutube: boolean;
  /** La duración que guarda la clase, aparte de la de sus videos */
  lessonSeconds: number | null;
}

export interface VideoMovesApi {
  list: () => Promise<OpeningResult<VideoMove[]>>;
  upload: InstructorApi['uploadLessonVideo'];
  status: InstructorApi['lessonVideoStatus'];
}

export async function listVideoMoves(
  cloud: Pick<SupabaseClient, 'rpc'>,
): Promise<OpeningResult<VideoMove[]>> {
  try {
    const reply = await cloud.rpc('admin_video_moves');
    if (reply.error) return failureOf(reply.error);
    const parsed = z.array(RowSchema).safeParse(reply.data ?? []);
    if (!parsed.success) return { ok: false, reason: 'failed' };
    return {
      ok: true,
      value: parsed.data.map((row): VideoMove => ({
        jobId: row.job_id,
        lessonId: row.lesson_id,
        part: row.part,
        subjectTitle: row.subject_title,
        blockTitle: row.block_title,
        lessonTitle: row.lesson_title,
        published: row.lesson_status === 'published',
        durationSeconds: row.duration_seconds,
        source: row.source,
        job: row.job_status,
        expectedSeconds: row.expected_seconds,
        measuredSeconds: row.measured_seconds,
        canRestore: row.can_restore,
        canYoutube: row.can_youtube,
        lessonSeconds: row.lesson_seconds,
      })),
    };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export const videoMovesApi: VideoMovesApi = {
  list: async () => {
    const cloud = await loadCloud().catch(() => null);
    return cloud ? listVideoMoves(cloud) : { ok: false, reason: 'failed' };
  },
  upload: instructorApi.uploadLessonVideo,
  status: instructorApi.lessonVideoStatus,
};
