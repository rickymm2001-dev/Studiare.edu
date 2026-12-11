import { useCloud } from '@/app/cloudState';

/** True cuando la nube ya revisó la sesión y no hay una abierta */
export function useSignedOut(): boolean {
  return useCloud((store) => store.state.status === 'signed-out');
}
