// El renglón de arriba. Las pestañas de estudio, la búsqueda de mazos y tarjetas y el menú con lo que se usa de vez en cuando
import {
  Ellipsis,
  FileDown,
  FileText,
  FileUp,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useEffect, useId, type RefObject } from 'react';
import { Link } from 'react-router';
import { screenPath } from '@/app/screens';
import { isPregradoBuild } from '@/config/audience';
import { isFeatureEnabled } from '@/config/featureFlags';
import { t } from '@/i18n/es-MX';
import { studyHubText } from '@/i18n/lanes/studyHub';
import { cn } from '@/ui/cn';
import { Button } from '@/ui/components/button';
import { Kbd } from '@/ui/components/key-hint';
import { Menu, MenuItem, MenuSeparator } from '@/ui/components/menu';
import { segmentedItem, segmentedList } from '@/ui/components/segmented-classes';

const text = studyHubText;

/** Repasar ya trae los mazos y la búsqueda, así que sus pestañas de antes no salen */
export function HubTabs() {
  const tabs = [
    { path: screenPath('review'), label: t.studyTabs.review },
    ...(isFeatureEnabled('courseArea')
      ? [{ path: screenPath('outlines'), label: t.navItems.outlines }]
      : []),
    ...(isFeatureEnabled('partialExam')
      ? [{ path: t.lanes.exam.paths.index, label: t.lanes.exam.tab }]
      : []),
  ];
  return (
    <nav aria-label={text.tabsLabel} className={cn(segmentedList, 'w-fit')}>
      {tabs.map((tab, index) => (
        <Link
          key={tab.path}
          to={tab.path}
          aria-current={index === 0 ? 'page' : undefined}
          className={segmentedItem(index === 0)}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** Donde la diagonal es una letra más, o el teclado es de otra ventana */
const TYPING = 'input, textarea, select, [contenteditable], [role="textbox"]';
const WINDOW = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/**
 * Aquí la diagonal lleva a esta búsqueda y no al buscador de la barra, que usa la misma tecla en las demás pantallas. Por
 * eso se atiende antes de que le llegue
 */
function useSlashFocus(inputRef: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(TYPING)) return;
      if (document.querySelector(WINDOW)) return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true });
    };
  }, [inputRef]);
}

export function HubSearchBox({
  value,
  open,
  inputRef,
  onChange,
  onOpen,
  onClose,
  onEnter,
  onArrowDown,
}: {
  value: string;
  /** Con los resultados a la vista */
  open: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (text: string) => void;
  onOpen: () => void;
  onClose: () => void;
  /** Abre la primera tarjeta encontrada */
  onEnter: () => void;
  /** Baja a la lista */
  onArrowDown: () => void;
}) {
  const id = useId();
  useSlashFocus(inputRef);
  return (
    <div role="search" aria-label={text.search.label} className="flex min-w-0 flex-1 gap-2">
      <div className="relative min-w-0 flex-1">
        <label htmlFor={id} className="sr-only">
          {text.search.label}
        </label>
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-fg-muted"
        />
        <input
          ref={inputRef}
          id={id}
          type="search"
          value={value}
          placeholder={text.search.placeholder}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && open) {
              event.preventDefault();
              onClose();
            } else if (event.key === 'Enter' && open) {
              event.preventDefault();
              onEnter();
            } else if (event.key === 'ArrowDown' && open) {
              event.preventDefault();
              onArrowDown();
            }
          }}
          className="min-h-touch w-full rounded-full border border-line-strong bg-surface pr-4 pl-12 text-base text-fg placeholder:text-ellipsis placeholder:text-fg-muted lg:pr-12 focus-visible:outline-2 focus-visible:outline-focus"
        />
        {value === '' ? (
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-4 hidden -translate-y-1/2 lg:block"
          >
            <Kbd>/</Kbd>
          </span>
        ) : null}
      </div>
      {open ? null : (
        <Button
          variant="secondary"
          className="shrink-0 max-sm:size-touch max-sm:px-0"
          aria-label={text.search.open}
          onClick={onOpen}
        >
          <SlidersHorizontal aria-hidden />
          <span className="max-sm:sr-only">{text.search.open}</span>
        </Button>
      )}
    </div>
  );
}

export function HubMenu({
  canEdit,
  onImport,
  onExport,
  onAi,
  onSettings,
}: {
  /** Sin curso activo se exporta y se ajusta, y no se crea */
  canEdit: boolean;
  onImport: () => void;
  onExport: () => void;
  onAi: () => void;
  onSettings: () => void;
}) {
  // En pregrado la IA solo viene con los planes a la venta, igual que en Mazos
  const withAi = canEdit && (!isPregradoBuild() || isFeatureEnabled('coursePlans'));
  return (
    <Menu
      trigger={
        <Button variant="ghost" size="icon" className="shrink-0" aria-label={text.menu.label}>
          <Ellipsis aria-hidden />
        </Button>
      }
    >
      {canEdit ? (
        <MenuItem onSelect={onImport}>
          <FileUp aria-hidden />
          {text.menu.import}
        </MenuItem>
      ) : null}
      <MenuItem onSelect={onExport}>
        <FileDown aria-hidden />
        {text.menu.export}
      </MenuItem>
      {withAi ? (
        <MenuItem onSelect={onAi}>
          <Sparkles aria-hidden />
          {text.menu.ai}
        </MenuItem>
      ) : null}
      {canEdit && isFeatureEnabled('fileCards') ? (
        <MenuItem asChild>
          <Link to={t.lanes.fileCards.paths.index}>
            <FileText aria-hidden />
            {text.menu.files}
          </Link>
        </MenuItem>
      ) : null}
      <MenuSeparator />
      <MenuItem onSelect={onSettings}>
        <SlidersHorizontal aria-hidden />
        {text.menu.settings}
      </MenuItem>
    </Menu>
  );
}
