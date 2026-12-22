/** Solo https, sin espacios. La base ya lo exige, y aquí se vuelve a revisar antes de poner el enlace */
export function isHttpsUrl(value: string): boolean {
  if (/\s/.test(value)) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}
