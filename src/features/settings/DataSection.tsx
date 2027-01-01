// Exportar mis datos, borrar mis datos y eliminar mi cuenta, en Privacidad de Configuración (4.5,
// D-101, B3 del plan del cambio). Venía de la pestaña Cuenta.
// Descargar mis datos dice que está preparando el archivo, y si algo falla lo dice y deja reintentar. Antes un fallo
// se quedaba callado. La dirección del archivo se suelta un momento después del clic, porque soltarla en el mismo
// instante puede dejar la descarga a medias en algunos navegadores.
// En pregrado las dos formas de borrar van en un cajón, detrás de un renglón, para que lo que no se puede deshacer no esté a
// la vista junto a la descarga. El cajón no se cierra mientras se borra.
import { Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useCloud, whenSessionChecked } from '@/app/cloudState';
import { removeLocalDrafts } from '@/app/localDrafts';
import { usePreferences } from '@/app/preferences';
import { isPregradoBuild } from '@/config/audience';
import { forgetStudentDates } from '@/data/catalog/studentDatesLocal';
import {
  courseExportUnavailable,
  exportMyCourseData,
  type CourseCloudExport,
} from '@/data/cloud/accountExport';
import { loadCloud } from '@/data/cloud/client';
import { fetchReminderPrefs } from '@/data/cloud/reminders';
import { readMySurveyResponse } from '@/data/cloud/survey';
import { useDataApi } from '@/data/context';
import {
  exportUserData,
  type PartyCloudExport,
  type RemindersCloudExport,
  type SurveyCloudExport,
} from '@/data/usecases/exportData';
import { exportMyPartyData } from '@/data/usecases/partyCloud';
import { t } from '@/i18n/es-MX';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { Button } from '@/ui/components/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/ui/components/card';
import { CardNestingContext } from '@/ui/components/cardNesting';
import { Disclosure } from '@/ui/components/disclosure';
import { SideDrawer } from '@/ui/components/side-drawer';
import { clearExamState } from '../exam/examStorage';
import { forgetSurveyLocal } from '../survey/surveyLocal';
import { exportNote } from './exportNote';
import { DeleteAccountCard, DeleteDataCard } from '../profile/DeleteCards';
import type { ReadySession } from '../shared/RequireSession';
import { SettingsRow } from './SettingsRow';

/** Cuánto se espera para soltar la dirección del archivo después del clic, como en el .ics del Calendario */
const REVOKE_DELAY_MS = 1000;

const text = settingsTabsText.privacy;
/** Dentro del cajón las tarjetas van sin marco, separadas por una línea */
const ERASE_NESTING = { title: text.erase, visit: 0 };

export function DataSection({ session }: { session: ReadySession }) {
  const api = useDataApi();
  const { deleteAllData } = api;
  const { user } = session;
  const signOut = usePreferences((state) => state.signOut);
  const pregrado = isPregradoBuild();
  const [erasing, setErasing] = useState(false);
  const [eraseBusy, setEraseBusy] = useState(false);
  const [exportState, setExportState] = useState<'idle' | 'busy' | 'failed'>('idle');
  // Se lee al pedir cada parte y no al pintar, porque la sesión pudo terminar de revisarse después del clic
  const unlinked = () => session.isDemo || useCloud.getState().state.status !== 'linked';
  // Lo de Party vive solo en la nube (B7). Se pide con la cuenta real conectada, nunca en la demostración
  const partyCloud = async (): Promise<PartyCloudExport | null> => {
    if (unlinked()) return null;
    const cloud = await loadCloud();
    return cloud ? exportMyPartyData(cloud) : { status: 'unavailable', reason: 'network' };
  };
  // Los recordatorios por correo (B15) también viven en la nube, con la misma regla
  const remindersCloud = async (): Promise<RemindersCloudExport | null> => {
    if (unlinked()) return null;
    const cloud = await loadCloud();
    const prefs = cloud ? await fetchReminderPrefs(cloud) : null;
    return prefs ? { status: 'included', data: prefs } : { status: 'unavailable' };
  };
  // La respuesta a la encuesta de los primeros días (B18) vive en la nube, con la misma regla. Sin respuesta sale null
  const surveyCloud = async (): Promise<SurveyCloudExport | null> => {
    if (unlinked()) return null;
    const cloud = await loadCloud();
    const mine = cloud ? await readMySurveyResponse(cloud) : null;
    return mine?.ok ? { status: 'included', data: mine.response } : { status: 'unavailable' };
  };
  // Lo de sus cursos (compras, accesos, avance de clases, intentos de cuestionario y fechas importantes) vive en la nube, con la misma regla
  const courseCloud = async (): Promise<CourseCloudExport | null> => {
    if (unlinked()) return null;
    const cloud = await loadCloud();
    return cloud ? exportMyCourseData(cloud) : courseExportUnavailable('network');
  };
  // El examen en curso vive en el navegador y no en la base, así que se borra aparte. Hay que leer
  // los perfiles antes, porque con la base borrada ya no se sabe de quién eran. Lo mismo el borrador de la encuesta y lo
  // que se decidió con su franja (B18), que también viven solo en este navegador
  const wipeLocal = async () => {
    if (!deleteAllData) return;
    const users = await api.repos.users.list();
    await deleteAllData();
    for (const { id } of users) clearExamState(id);
    forgetSurveyLocal();
    forgetStudentDates();
    removeLocalDrafts();
  };
  const download = async () => {
    if (exportState === 'busy') return;
    setExportState('busy');
    try {
      // Sin conexión sale lo de este dispositivo y el archivo lo dice
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      // Recién abierta la página la sesión todavía se revisa. Sin esperarla el archivo saldría sin lo de la nube
      if (!offline && !session.isDemo) await whenSessionChecked();
      const data = await exportUserData(api.repos, user.id, {
        partyCloud,
        remindersCloud,
        surveyCloud,
        courseCloud,
        offline,
      });
      // La nota va primero para que quien abra el archivo la lea antes que los datos
      const file = { note: exportNote(data.cloudData), ...data };
      const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `mis-datos-${user.alias}.json`;
      link.click();
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, REVOKE_DELAY_MS);
      setExportState('idle');
    } catch {
      setExportState('failed');
    }
  };
  const exportLabel =
    exportState === 'busy'
      ? t.settings.exporting
      : exportState === 'failed'
        ? t.settings.exportRetry
        : t.settings.export;
  const exportError =
    exportState === 'failed' ? (
      <p role="alert" className="text-sm text-danger">
        {t.settings.exportFailed}
      </p>
    ) : null;
  return (
    <>
      <Card aria-labelledby="exportar-titulo">
        <CardHeader>
          <CardTitle as={pregrado ? 'h2' : 'h3'} id="exportar-titulo">
            {t.settings.exportTitle}
          </CardTitle>
          <CardDescription>
            {pregrado ? text.exportShort : t.settings.exportDescription}
          </CardDescription>
        </CardHeader>
        <Button
          variant={pregrado ? 'primary' : 'secondary'}
          className={pregrado ? 'mt-2 w-full sm:max-lg:w-auto sm:max-lg:self-start' : 'self-start'}
          disabled={exportState === 'busy'}
          onClick={() => {
            void download();
          }}
        >
          <Download aria-hidden />
          {exportLabel}
        </Button>
        {/* Con el cajón abierto la falla se dice adentro, para no avisar dos veces */}
        {erasing ? null : exportError}
        {pregrado ? (
          <Disclosure
            title={text.exportDetail}
            variant="row"
            className="mt-2"
            summaryClassName="px-0 hover:bg-transparent"
            bodyClassName="px-0"
          >
            <p className="text-sm leading-relaxed text-fg-muted">{t.settings.exportDescription}</p>
          </Disclosure>
        ) : null}
        {pregrado && deleteAllData ? (
          <div className="-mb-2 mt-2 flex flex-col border-t border-line pt-2">
            <SettingsRow
              icon={Trash2}
              label={text.erase}
              onClick={() => {
                setErasing(true);
              }}
            />
          </div>
        ) : null}
      </Card>
      {pregrado && deleteAllData ? (
        <SideDrawer
          open={erasing}
          onClose={() => {
            if (!eraseBusy) setErasing(false);
          }}
          title={text.erase}
          icon={Trash2}
          closeLabel={text.closeErase}
        >
          <CardNestingContext value={ERASE_NESTING}>
            <div className="flex flex-col gap-6">
              {/* La misma descarga de la tarjeta, a la mano antes de algo que no se deshace */}
              <div className="flex flex-col gap-3">
                <p className="text-sm text-fg-muted">{text.exportFirst}</p>
                <Button
                  variant="tint"
                  className="self-start"
                  disabled={exportState === 'busy' || eraseBusy}
                  onClick={() => {
                    void download();
                  }}
                >
                  <Download aria-hidden />
                  {exportLabel}
                </Button>
                {exportError}
              </div>
              <DeleteDataCard
                loadCloud={loadCloud}
                wipeLocal={wipeLocal}
                onDone={signOut}
                onBusyChange={setEraseBusy}
              />
              <DeleteAccountCard
                loadCloud={loadCloud}
                wipeLocal={wipeLocal}
                onDone={signOut}
                onBusyChange={setEraseBusy}
              />
            </div>
          </CardNestingContext>
        </SideDrawer>
      ) : null}
      {!pregrado && deleteAllData ? (
        <>
          <DeleteDataCard loadCloud={loadCloud} wipeLocal={wipeLocal} onDone={signOut} />
          <DeleteAccountCard loadCloud={loadCloud} wipeLocal={wipeLocal} onDone={signOut} />
        </>
      ) : null}
    </>
  );
}
