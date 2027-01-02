// Una zona horaria con nombre, para leerla en Configuración. Lo que se guarda sigue siendo la clave, por ejemplo
// America/Merida. Las de México van a mano, con el nombre de su zona en la ley, porque el navegador les dice hora
// estándar central. Las demás llevan su ciudad y el nombre en español que da el navegador
const MEXICO: Readonly<Record<string, string>> = {
  'America/Mexico_City': 'Ciudad de México, hora del centro',
  'America/Merida': 'Mérida, hora del centro',
  'America/Monterrey': 'Monterrey, hora del centro',
  'America/Matamoros': 'Matamoros, hora del centro',
  'America/Bahia_Banderas': 'Bahía de Banderas, hora del centro',
  'America/Chihuahua': 'Chihuahua, hora del centro',
  'America/Ojinaga': 'Ojinaga, hora del centro',
  'America/Cancun': 'Cancún, hora del sureste',
  'America/Mazatlan': 'Mazatlán, hora del Pacífico',
  'America/Hermosillo': 'Hermosillo, hora del Pacífico',
  'America/Ciudad_Juarez': 'Ciudad Juárez, hora del Pacífico',
  'America/Tijuana': 'Tijuana, hora del noroeste',
};

/** El nombre en español que da el navegador, o null si no conoce la zona o no sabe decirlo */
function browserName(zone: string): string | null {
  try {
    const parts = new Intl.DateTimeFormat('es-MX', {
      timeZone: zone,
      timeZoneName: 'longGeneric',
    }).formatToParts(new Date());
    return parts.find((part) => part.type === 'timeZoneName')?.value ?? null;
  } catch {
    return null;
  }
}

/** Cómo se lee una zona horaria, por ejemplo Mérida, hora del centro */
export function timeZoneName(zone: string): string {
  const known = MEXICO[zone];
  if (known) return known;
  // Las claves como UTC o Etc/GMT+6 no tienen ciudad
  const hasCity = zone.includes('/') && !zone.startsWith('Etc/');
  const city = hasCity ? (zone.split('/').at(-1) ?? zone).replaceAll('_', ' ') : null;
  const name = browserName(zone);
  if (city) return name ? `${city}, ${name}` : city;
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : zone;
}
