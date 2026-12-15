// A qué aplica un cupón. Un botón que dice lo elegido y, al abrirlo, la lista para marcar uno o más elementos debajo del
// formulario. Un cupón cubre todo el catálogo, cursos completos (con lo que se les agregue después) o unidades y clases
// sueltas, así que al marcar de un grupo los otros dos esperan a que se quite
import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { t } from '@/i18n/es-MX';
import { cn } from '@/ui/cn';
import { CheckboxField, TextField } from '@/ui/components/field';
import {
  NO_CHOICE,
  describeChoice,
  toggleTarget,
  type CouponTargets,
  type LoadTargets,
  type TargetChoice,
} from './couponTargets';

const copy = t.lanes.cart.admin.form;

/** Desde cuántas unidades y clases aparece el buscador */
const SEARCH_FROM = 12;

const plain = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export function CouponTargetsField({
  choice,
  onChange,
  loadTargets,
  error,
  className,
  panelClassName,
}: {
  choice: TargetChoice;
  onChange: (choice: TargetChoice) => void;
  loadTargets: LoadTargets;
  error: string | null;
  className?: string;
  panelClassName?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [load, setLoad] = useState<
    { status: 'idle' | 'loading' | 'failed' } | { status: 'ready'; targets: CouponTargets }
  >({ status: 'idle' });

  const toggleOpen = () => {
    setOpen(!open);
    if (open || load.status === 'loading' || load.status === 'ready') return;
    setLoad({ status: 'loading' });
    void loadTargets().then((result) => {
      setLoad(result.ok ? { status: 'ready', targets: result.targets } : { status: 'failed' });
    });
  };

  const targets = load.status === 'ready' ? load.targets : null;
  const loose =
    targets?.products.filter((item) => !item.wholeCourse || choice.ids.has(item.id)) ?? [];
  const wanted = plain(search.trim());
  const shown = wanted === '' ? loose : loose.filter((item) => plain(item.title).includes(wanted));

  const group = (
    title: string,
    scope: 'products' | 'subjects',
    items: readonly { id: string; title: string }[],
  ) => (
    <fieldset
      disabled={choice.scope !== null && choice.scope !== scope}
      className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0 disabled:opacity-50"
    >
      <legend className="mb-2 p-0 text-sm font-semibold text-fg-muted">{title}</legend>
      {scope === 'products' && loose.length >= SEARCH_FROM ? (
        <TextField
          label={copy.targetsSearch}
          labelHidden
          placeholder={copy.targetsSearch}
          type="search"
          autoComplete="off"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
        />
      ) : null}
      {items.length === 0 ? (
        <p className="m-0 text-sm text-fg-muted">{copy.targetsEmpty}</p>
      ) : (
        <div className="flex max-h-64 flex-col gap-2 overflow-y-auto">
          {items.map((item) => (
            <CheckboxField
              key={item.id}
              label={item.title}
              checked={choice.scope === scope && choice.ids.has(item.id)}
              onChange={() => {
                onChange(toggleTarget(choice, scope, item.id));
              }}
            />
          ))}
        </div>
      )}
    </fieldset>
  );

  return (
    <>
      <div className={cn('flex min-w-0 flex-col gap-1', className)}>
        <span id={`${id}-nombre`} className="font-semibold text-fg">
          {copy.targets}
        </span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-lista`}
          aria-labelledby={`${id}-nombre ${id}-valor`}
          aria-describedby={error ? `${id}-error` : undefined}
          onClick={toggleOpen}
          className="flex min-h-12 w-full items-center gap-2 rounded-md border-[1.5px] border-line-strong bg-surface px-4 text-left text-base text-fg focus-visible:border-indicator focus-visible:outline-2 focus-visible:outline-focus"
        >
          <span id={`${id}-valor`} className="min-w-0 flex-1 truncate">
            {describeChoice(choice, targets)}
          </span>
          <ChevronDown
            aria-hidden
            className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')}
          />
        </button>
        {error ? (
          <p id={`${id}-error`} role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
      <div
        id={`${id}-lista`}
        role="group"
        aria-labelledby={`${id}-nombre`}
        hidden={!open}
        className={cn(
          'flex-col gap-4 rounded-lg border border-line p-4',
          open && 'flex',
          panelClassName,
        )}
      >
        <p className="m-0 text-sm text-fg-muted">{copy.targetsHint}</p>
        <CheckboxField
          label={copy.scopeAll}
          checked={choice.scope === 'all'}
          disabled={choice.scope === 'products' || choice.scope === 'subjects'}
          onChange={(event) => {
            onChange(event.target.checked ? { scope: 'all', ids: new Set() } : NO_CHOICE);
          }}
        />
        {load.status === 'loading' ? (
          <p role="status" className="m-0 text-sm text-fg-muted">
            {copy.targetsLoading}
          </p>
        ) : null}
        {load.status === 'failed' ? (
          <p role="alert" className="m-0 text-sm text-danger">
            {copy.targetsFailed}
          </p>
        ) : null}
        {targets ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {group(copy.scopeSubjects, 'subjects', targets.subjects)}
            {group(copy.scopeProducts, 'products', shown)}
          </div>
        ) : null}
      </div>
    </>
  );
}
