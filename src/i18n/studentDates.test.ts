// Los textos de la cuenta no hablan de fechas ni de instructores mientras el aviso nuevo no se publique. Con la bandera
// studentDates apagada nadie más ve el nombre completo. Los textos nuevos van en la rama del aviso de privacidad
import { describe, expect, it } from 'vitest';
import { accountsText } from './accounts';
import { featureText } from './features';
import { settingsPageText } from './settingsPage';

describe('los textos de la cuenta con la bandera studentDates apagada', () => {
  it('no anuncian algo que la cuenta todavía no tiene', () => {
    const shown = [
      accountsText.identity.fullNameHint,
      settingsPageText.profile.description,
      settingsPageText.exportNotes.offline,
      featureText.settings.exportDescription,
      featureText.settings.deleteCloudNote,
    ];
    for (const text of shown) expect(text).not.toMatch(/instructor|fechas importantes|Calendario/);
  });
});
