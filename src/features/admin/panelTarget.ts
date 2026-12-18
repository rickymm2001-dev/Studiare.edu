// A qué va un enlace dentro de un panel, como la compra de un aviso o la cuenta de quien lo causó. Viaja en el estado de la
// navegación y no en la dirección, porque un correo o el id de una cuenta no deben quedar en el historial ni en un enlace
import { useLocation } from 'react-router';

export interface PanelTarget {
  orderId?: string;
  person?: { userId: string; email: string | null; alias: string | null };
  subjectId?: string;
  /** Se va a escribir su ficha de instructor, que en un administrador está en un apartado cerrado */
  instructorFile?: boolean;
  /** Un cupón por crear, con su código ya puesto en el formulario de Cupones. El porcentaje, si se sabe */
  coupon?: { code: string; percent: number | null };
}

export interface PanelTargetState {
  panelTarget: PanelTarget;
}

export const targetState = (panelTarget: PanelTarget): PanelTargetState => ({ panelTarget });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** El destino y la llave de esta navegación, para abrirlo una vez por clic */
export function usePanelTarget(): { target: PanelTarget | null; key: string } {
  const { state, key } = useLocation() as { state: unknown; key: string };
  const target: PanelTarget | null =
    isRecord(state) && isRecord(state.panelTarget) ? state.panelTarget : null;
  return { target, key };
}
