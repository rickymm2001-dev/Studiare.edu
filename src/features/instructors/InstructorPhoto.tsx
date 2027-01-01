// La foto pública de un instructor. La política de seguridad de la app no deja pintar imágenes de otros sitios, y el
// almacén de las fotos es otro sitio. Por eso la foto se baja por la conexión permitida, igual que la foto de perfil del
// alumno, y se pinta desde la memoria. Mientras baja, sin conexión o si falla, van las iniciales
import { useEffect, useState } from 'react';
import { INSTRUCTOR_PHOTO_MAX_BYTES } from '@/data/instructor/profiles';
import { Avatar } from '@/ui/components/avatar';

/** Una dirección de la memoria del navegador, lista para pintarse, o null mientras no haya foto */
function useInstructorPhoto(url: string | null): string | null {
  const [photo, setPhoto] = useState<{ url: string; src: string } | null>(null);
  useEffect(() => {
    if (url === null) return;
    const request = new AbortController();
    let src: string | null = null;
    const download = async () => {
      const reply = await fetch(url, { signal: request.signal, credentials: 'omit' });
      if (!reply.ok) return;
      const file = await reply.blob();
      if (request.signal.aborted) return;
      if (!file.type.startsWith('image/') || file.size > INSTRUCTOR_PHOTO_MAX_BYTES) return;
      src = URL.createObjectURL(file);
      setPhoto({ url, src });
    };
    // Sin foto se quedan las iniciales, que es lo mismo que ve quien no subió una
    download().catch(() => undefined);
    return () => {
      request.abort();
      if (src === null) return;
      URL.revokeObjectURL(src);
      setPhoto(null);
    };
  }, [url]);
  return photo !== null && photo.url === url ? photo.src : null;
}

export function InstructorPhoto({
  name,
  url,
  className,
}: {
  name: string;
  /** La dirección pública que da instructorPhotoUrl, que revisa la forma de la ruta. null sin foto */
  url: string | null | undefined;
  className?: string;
}) {
  const src = useInstructorPhoto(url ?? null);
  return <Avatar name={name} src={src} {...(className === undefined ? {} : { className })} />;
}
