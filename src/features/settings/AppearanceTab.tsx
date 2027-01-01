// Pestaña Apariencia de Configuración en pregrado. Cada cambio se aplica y se guarda al momento, con un aviso que deja
// deshacerlo, así no hay barra de guardar. Lo que casi nadie cambia va en Avanzado. AppearanceSettings, con su borrador y su
// barra, sigue siendo la del ENARM
import { Check, PartyPopper } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { usePreferences } from '@/app/preferences';
import { t } from '@/i18n/es-MX';
import { settingsTabsText } from '@/i18n/lanes/settingsTabs';
import { FONT_CHOICES, FONT_FAMILIES, SIZE_CHOICES, type Appearance } from '@/ui/appearance';
import { celebrate } from '@/ui/celebrate';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Card, CardTitle } from '@/ui/components/card';
import { Disclosure } from '@/ui/components/disclosure';
import { SegmentedControl } from '@/ui/components/segmented';
import { SwitchField } from '@/ui/components/switch';
import { dismissToast, showToast } from '@/ui/components/toastStore';
import { THEME_PREFERENCES } from '@/ui/theme';
import { TabColumns } from './TabColumns';
import { ThemePreview } from './ThemePreview';

const text = t.appearance;
const tabText = settingsTabsText.appearance;

/** Una opción que se elige viéndola. La elegida lleva borde cielo sobre pastel y una palomita */
function Choice({
  label,
  selected,
  onClick,
  className,
  children,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'press flex min-w-0 flex-col overflow-hidden rounded-md border-2 text-left',
        selected
          ? 'border-indicator bg-primary-soft'
          : 'border-line bg-surface hover:border-line-strong',
        className,
      )}
    >
      {children}
    </button>
  );
}

function ChoiceName({ name, selected }: { name: ReactNode; selected: boolean }) {
  return (
    <span className="flex w-full items-center justify-between gap-1 text-sm font-semibold text-fg">
      {name}
      {selected ? <Check aria-hidden className="size-4 shrink-0 text-primary-ink" /> : null}
    </span>
  );
}

export function AppearanceTab() {
  const appearance = usePreferences((state) => state.appearance);
  const theme = usePreferences((state) => state.theme);
  const setAppearance = usePreferences((state) => state.setAppearance);
  const setTheme = usePreferences((state) => state.setTheme);
  // Un solo aviso a la vez. Deshacer siempre es del último cambio
  const notice = useRef<number | null>(null);
  const announce = (message: string, undo: () => void) => {
    if (notice.current !== null) dismissToast(notice.current);
    notice.current = showToast({
      text: message,
      action: { label: tabText.undo, onSelect: undo },
    });
  };
  const change = <K extends keyof Appearance>(key: K, value: Appearance[K], message: string) => {
    const before = appearance[key];
    if (before === value) return;
    setAppearance({ [key]: value });
    // Deshacer regresa solo lo que cambió, no lo demás
    announce(message, () => {
      setAppearance({ [key]: before });
    });
  };

  return (
    <TabColumns
      main={
        <>
          <Card aria-labelledby="tema-titulo">
            <CardTitle id="tema-titulo" className="mb-3">
              {t.theme.legend}
            </CardTitle>
            <div className="@container">
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                {THEME_PREFERENCES.map((option) => (
                  <Choice
                    key={option}
                    label={t.theme[option]}
                    selected={theme === option}
                    onClick={() => {
                      if (theme === option) return;
                      setTheme(option);
                      announce(tabText.changed.theme[option], () => {
                        setTheme(theme);
                      });
                    }}
                  >
                    <ThemePreview theme={option} />
                    {/* En un teléfono muy angosto el nombre se queda con el lugar de la palomita. El borde y el fondo ya dicen cuál es */}
                    <span className="flex min-h-touch w-full items-center border-t border-line px-2.5 py-2 max-[359px]:px-1.5 max-[359px]:[&_svg]:hidden">
                      <ChoiceName
                        name={
                          option === 'system' ? (
                            <>
                              {/* El nombre completo no cabe en una miniatura angosta. El botón siempre lo dice completo */}
                              <span className="@xl:hidden">{tabText.systemShort}</span>
                              <span className="hidden @xl:inline">{t.theme.system}</span>
                            </>
                          ) : (
                            t.theme[option]
                          )
                        }
                        selected={theme === option}
                      />
                    </span>
                  </Choice>
                ))}
              </div>
            </div>
          </Card>
          <Card aria-labelledby="tamano-titulo">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <CardTitle id="tamano-titulo">{text.size}</CardTitle>
              {/* En el teléfono van dos y dos, porque Muy grande no cabe en una cuarta parte y menos con la letra grande */}
              <div className="max-[479px]:w-full">
                <SegmentedControl
                  label={text.size}
                  value={appearance.size}
                  options={SIZE_CHOICES.map((size) => ({ value: size, label: text.sizes[size] }))}
                  onChange={(size) => {
                    change('size', size, tabText.changed.size(text.sizes[size]));
                  }}
                  className="max-[479px]:grid max-[479px]:w-full max-[479px]:grid-cols-2 max-[479px]:rounded-xl"
                  itemClassName="max-lg:min-h-touch max-xl:px-2.5"
                />
              </div>
            </div>
            <p className="rounded-md bg-muted px-4 py-5 text-base leading-relaxed text-fg">
              {tabText.sample}
            </p>
          </Card>
        </>
      }
      aside={
        <Card aria-label={tabText.movement}>
          <SwitchField
            label={text.animations}
            hint={text.animationsHint}
            checked={appearance.animations}
            onChange={(on) => {
              change('animations', on, tabText.changed.animations(on));
            }}
          />
          <Disclosure
            title={tabText.advanced}
            className="-mb-2 mt-4 rounded-none border-0 border-t bg-transparent pt-2"
            summaryClassName="px-0 hover:bg-transparent"
            bodyClassName="gap-4 border-t-0 px-0 pb-2"
          >
            <fieldset>
              <legend className="mb-2 font-semibold text-fg">{text.font}</legend>
              <div className="grid grid-cols-2 gap-2">
                {FONT_CHOICES.map((font) => {
                  const [name, hint] = text.fonts[font];
                  return (
                    <Choice
                      key={font}
                      label={name}
                      selected={appearance.font === font}
                      onClick={() => {
                        change('font', font, tabText.changed.font(name));
                      }}
                      className="gap-1 p-3"
                    >
                      <span
                        aria-hidden
                        className="text-xl"
                        style={{ fontFamily: FONT_FAMILIES[font] }}
                      >
                        Aa
                      </span>
                      <ChoiceName name={name} selected={appearance.font === font} />
                      <span className="text-xs text-fg-muted">{hint}</span>
                    </Choice>
                  );
                })}
              </div>
            </fieldset>
            <SwitchField
              label={text.confetti}
              checked={appearance.confetti}
              disabled={!appearance.animations}
              onChange={(on) => {
                change('confetti', on, tabText.changed.confetti(on));
              }}
            />
            <SwitchField
              label={text.sounds}
              checked={appearance.sounds}
              onChange={(on) => {
                change('sounds', on, tabText.changed.sounds(on));
              }}
            />
            <Button
              variant="tint"
              size="sm"
              className="self-start max-lg:min-h-touch"
              onClick={() => {
                celebrate('goal');
              }}
            >
              <PartyPopper aria-hidden />
              {text.tryIt}
            </Button>
          </Disclosure>
        </Card>
      }
    />
  );
}
