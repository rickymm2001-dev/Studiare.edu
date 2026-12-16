// La dirección de la invitación a un grupo de estudio. Es el único lugar que la arma
import { supportLaneText } from '@/i18n/lanes/support';

export const groupInvitePattern = supportLaneText.join.path;
export const groupInvitePath = (code: string): string =>
  groupInvitePattern.replace(':code', encodeURIComponent(code));
