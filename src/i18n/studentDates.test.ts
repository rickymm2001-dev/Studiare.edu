// Los textos de la cuenta que se publican junto con el aviso de privacidad de las fechas del alumno. Dicen que el
// instructor ve el nombre completo solo en las fechas visibles y solo si el alumno lo acepta
import { describe, expect, it } from 'vitest';
import { isPregradoBuild } from '@/config/audience';
import { accountsText } from './accounts';
import { featureText } from './features';
import { settingsPageText } from './settingsPage';

describe('los textos de la cuenta con las fechas del alumno', () => {
  it('dicen cuándo ve el instructor el nombre completo', () => {
    expect(accountsText.identity.fullNameHint).toMatch(/instructor.*visibles.*solo si lo aceptas/);
    expect(settingsPageText.exportNotes.offline).toContain('fechas importantes');
  });

  it.runIf(isPregradoBuild())('lo dicen también Configuración y sus datos, en pregrado', () => {
    expect(settingsPageText.profile.description).toMatch(
      /instructor.*visibles.*solo si lo aceptas/,
    );
    expect(featureText.settings.exportDescription).toContain('fechas importantes');
    expect(featureText.settings.deleteCloudNote).toContain('fechas importantes');
  });
});
