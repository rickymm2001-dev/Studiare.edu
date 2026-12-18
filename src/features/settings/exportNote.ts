// La nota en español que abre el archivo de Descargar mis datos. Dice si trae lo de la nube, qué faltó o si solo trae
// lo de este dispositivo, para que quien lo abra no dé por completo un archivo que salió sin conexión
import type { ExportCloudData } from '@/data/usecases/exportData';
import { settingsPageText } from '@/i18n/settingsPage';

const text = settingsPageText.exportNotes;

export function exportNote(cloudData: ExportCloudData): string {
  if (cloudData.status !== 'partial') return text[cloudData.status];
  const names = cloudData.missing.map((part) => text.parts[part] ?? part);
  return text.partial(new Intl.ListFormat('es-MX', { type: 'conjunction' }).format(names));
}
