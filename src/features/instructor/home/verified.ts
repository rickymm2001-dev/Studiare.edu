// A quién le toca la palomita. Es la misma revisión que ya hace el administrador, no un dato nuevo. Su página está
// publicada y alguien aprobó su semblanza y su foto
import type { HomeProfile } from './homeData';

type Profile = NonNullable<HomeProfile['profile']>;

export const isVerified = (
  profile: Pick<Profile, 'published' | 'bioState' | 'photoState' | 'photoPath'> | null,
): boolean =>
  profile !== null &&
  profile.published &&
  profile.bioState === 'approved' &&
  profile.photoState === 'approved' &&
  profile.photoPath !== null;
