// Qué clases están subiendo su video en esta pestaña. Mientras sube, el servidor todavía no sabe de ese video y dice que falta. Con
// esto el renglón y el resumen dicen que se está subiendo, y no se puede eliminar ni mover. La subida vive fuera de las
// pantallas (lesson/videoUploads.ts), así que también cuenta la que empezó en la pantalla de la clase. Un archivo que termina de
// subir mientras tanto (lesson/fileUploads.ts) también vuelve a leer el curso
import { useEffect, useMemo, useState } from 'react';
import type { SubjectTree } from '@/data/instructor/instructorApi';
import { onFileUploadEnded } from '../lesson/fileUploads';
import { onVideoUploadEnded, useUploadingVideos } from '../lesson/videoUploads';

const NONE: ReadonlySet<string> = new Set();

export function useUploadingLessons(tree: SubjectTree, reload: () => void): ReadonlySet<string> {
  const sending = useUploadingVideos();
  // Las que ya llegaron completas y falta volver a leer el curso para saber en qué van. El curso recién leído ya las trae
  const [sent, setSent] = useState(NONE);
  const [read, setRead] = useState(tree);
  if (read !== tree) {
    setRead(tree);
    setSent(NONE);
  }
  useEffect(
    () =>
      onVideoUploadEnded((lessonId, arrived) => {
        if (arrived) setSent((before) => new Set([...before, lessonId]));
        reload();
      }),
    [reload],
  );
  useEffect(() => onFileUploadEnded(reload), [reload]);
  return useMemo(() => new Set([...sending, ...sent]), [sending, sent]);
}
