// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog, Dialog } from './dialog';
import {
  Bubble,
  Menu,
  MenuCheckItem,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
} from './menu';
import { Toaster } from './toast';
import { dismissToast, showToast, TOAST_EXIT_MS, TOAST_MS, useToasts } from './toastStore';

beforeAll(() => {
  // Radix lo pide para colocar lo que flota y jsdom no lo trae
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
    },
  );
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.hasPointerCapture = () => false;
});

function DialogHost({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        Abrir
      </button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          onClose?.();
        }}
        title="Nuevo mazo"
        description="Ponle un nombre que reconozcas."
        closeLabel="Cerrar"
        footer={<button type="button">Crear mazo</button>}
      >
        <label>
          Nombre
          <input />
        </label>
      </Dialog>
    </>
  );
}

describe('Dialog', () => {
  it('lleva nombre y descripción, atrapa el foco y con Escape lo regresa a donde estaba', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<DialogHost onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Nuevo mazo' });
    expect(dialog).toHaveAccessibleDescription('Ponle un nombre que reconozcas.');
    for (let step = 0; step < 5; step += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(opener).toHaveFocus();
  });

  it('el botón de cerrar tiene nombre', async () => {
    const user = userEvent.setup();
    render(<DialogHost />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('ConfirmDialog', () => {
  const props = {
    open: true,
    title: '¿Eliminar este mazo?',
    body: 'Sus 40 tarjetas se borran y no se pueden recuperar.',
    confirmLabel: 'Eliminar mazo',
    cancelLabel: 'Cancelar',
    danger: true,
  };

  it('empieza en Cancelar, para que Enter por error no borre nada', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog {...props} onConfirm={onConfirm} onCancel={onCancel} />);
    const dialog = screen.getByRole('alertdialog', { name: '¿Eliminar este mazo?' });
    expect(dialog).toHaveAccessibleDescription(props.body);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('confirmar avisa una vez y no cierra solo', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog {...props} onConfirm={onConfirm} onCancel={onCancel} />);
    await user.click(screen.getByRole('button', { name: 'Eliminar mazo' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeVisible();
  });

  it('mientras guarda no se puede tocar ni cerrar con Escape', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(<ConfirmDialog {...props} busy onConfirm={vi.fn()} onCancel={onCancel} />);
    expect(screen.getByRole('button', { name: 'Eliminar mazo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe('Menu', () => {
  it('se abre y se recorre con el teclado, y al elegir se cierra', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onRemove = vi.fn();
    render(
      <Menu trigger={<button type="button">Más acciones</button>}>
        <MenuItem onSelect={onEdit}>Editar</MenuItem>
        <MenuItem disabled>Compartir</MenuItem>
        <MenuSeparator />
        <MenuItem danger onSelect={onRemove}>
          Eliminar
        </MenuItem>
      </Menu>,
    );
    const trigger = screen.getByRole('button', { name: 'Más acciones' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const menu = screen.getByRole('menu', { name: 'Más acciones' });
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(3);
    expect(screen.getByRole('menuitem', { name: 'Editar' })).toHaveFocus();
    // Se salta la que está deshabilitada
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Eliminar' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  it('la opción resaltada lleva una sola marca, anillo con el teclado y pastel con el puntero', async () => {
    const user = userEvent.setup();
    render(
      <Menu trigger={<button type="button">Más acciones</button>}>
        <MenuItem>Editar</MenuItem>
        <MenuItem danger>Eliminar</MenuItem>
      </Menu>,
    );
    screen.getByRole('button', { name: 'Más acciones' }).focus();
    await user.keyboard('{Enter}');
    for (const [name, fill] of [
      ['Editar', 'bg-primary-soft'],
      ['Eliminar', 'bg-danger-soft'],
    ] as const) {
      const item = screen.getByRole('menuitem', { name });
      expect(item).toHaveClass(`data-highlighted:not-focus-visible:${fill}`, '-outline-offset-2');
      expect(item).not.toHaveClass(`data-highlighted:${fill}`);
    }
  });

  it('una opción prendida lo dice con aria-checked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Menu trigger={<button type="button">Ordenar</button>}>
        <MenuCheckItem checked onCheckedChange={onChange}>
          Por nombre
        </MenuCheckItem>
        <MenuCheckItem checked={false} onCheckedChange={onChange}>
          Por fecha
        </MenuCheckItem>
      </Menu>,
    );
    await user.click(screen.getByRole('button', { name: 'Ordenar' }));
    expect(screen.getByRole('menuitemcheckbox', { name: 'Por nombre' })).toBeChecked();
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Por fecha' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('entre varias, solo una está puesta y el grupo tiene nombre', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Menu trigger={<button type="button">Ordenar</button>}>
        <MenuRadioGroup aria-label="Orden" value="nombre" onValueChange={onChange}>
          <MenuRadioItem value="nombre">Por nombre</MenuRadioItem>
          <MenuRadioItem value="fecha">Por fecha</MenuRadioItem>
        </MenuRadioGroup>
      </Menu>,
    );
    await user.click(screen.getByRole('button', { name: 'Ordenar' }));
    expect(screen.getByRole('group', { name: 'Orden' })).toBeVisible();
    expect(screen.getByRole('menuitemradio', { name: 'Por nombre' })).toBeChecked();
    await user.click(screen.getByRole('menuitemradio', { name: 'Por fecha' }));
    expect(onChange).toHaveBeenCalledWith('fecha');
  });
});

describe('Bubble', () => {
  it('se abre desde su botón, tiene nombre y se cierra con Escape', async () => {
    const user = userEvent.setup();
    render(
      <Bubble trigger={<button type="button">Filtros</button>} label="Filtros de personas">
        <button type="button">Solo activas</button>
      </Bubble>,
    );
    const trigger = screen.getByRole('button', { name: 'Filtros' });
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Filtros de personas' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Solo activas' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
  });
});

describe('avisos breves', () => {
  afterEach(() => {
    vi.useRealTimers();
    act(() => {
      useToasts.setState({ toasts: [] });
    });
  });

  it('Deshacer hace lo suyo y quita el aviso', async () => {
    const user = userEvent.setup();
    const undo = vi.fn();
    render(<Toaster />);
    act(() => {
      showToast({ text: 'Tarjeta archivada', action: { label: 'Deshacer', onSelect: undo } });
    });
    expect(screen.getByText('Tarjeta archivada')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Tarjeta archivada')).toBeNull();
  });

  it('se cierra con su botón', async () => {
    const user = userEvent.setup();
    render(<Toaster />);
    act(() => {
      showToast({ text: 'Cambios guardados' });
    });
    await user.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByText('Cambios guardados')).toBeNull();
    await waitFor(() => {
      expect(useToasts.getState().toasts).toHaveLength(0);
    });
  });

  it('con acción dura 10 segundos y se detiene con el foco encima', () => {
    vi.useFakeTimers();
    render(<Toaster />);
    act(() => {
      showToast({ text: 'Apunte borrado', action: { label: 'Deshacer', onSelect: vi.fn() } });
    });
    act(() => {
      vi.advanceTimersByTime(TOAST_MS.withAction - 500);
    });
    expect(useToasts.getState().toasts).toHaveLength(1);
    act(() => {
      screen.getByRole('button', { name: 'Deshacer' }).focus();
    });
    act(() => {
      vi.advanceTimersByTime(TOAST_MS.withAction);
    });
    expect(useToasts.getState().toasts).toHaveLength(1);
    act(() => {
      (document.activeElement as HTMLElement).blur();
    });
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(useToasts.getState().toasts).toHaveLength(0);
  });

  const action = { label: 'Deshacer', onSelect: () => undefined };

  it('uno que solo informa toma el lugar del anterior, y los que traen Deshacer se quedan', () => {
    vi.useFakeTimers();
    const texts = () => useToasts.getState().toasts.map((toast) => toast.text);
    showToast({ text: 'Creaste Anatomía' });
    showToast({ text: 'Tarjeta suspendida', action });
    showToast({ text: 'Creaste Histología' });
    vi.advanceTimersByTime(TOAST_EXIT_MS);
    expect(texts()).toEqual(['Tarjeta suspendida', 'Creaste Histología']);
    showToast({ text: 'Apunte borrado', action });
    vi.advanceTimersByTime(TOAST_EXIT_MS);
    expect(texts()).toEqual(['Tarjeta suspendida', 'Creaste Histología', 'Apunte borrado']);
  });

  it('guarda hasta tres y se puede quitar uno por su id', () => {
    vi.useFakeTimers();
    const texts = () => useToasts.getState().toasts.map((toast) => toast.text);
    const ids = ['uno', 'dos', 'tres', 'cuatro'].map((text) => showToast({ text, action }));
    vi.advanceTimersByTime(TOAST_EXIT_MS);
    expect(texts()).toEqual(['dos', 'tres', 'cuatro']);
    dismissToast(ids[2] ?? -1);
    vi.advanceTimersByTime(TOAST_EXIT_MS);
    expect(texts()).toEqual(['dos', 'cuatro']);
  });

  it('el que se cierra sigue en la lista mientras se desvanece, y uno nuevo no saca a otro por él', () => {
    vi.useFakeTimers();
    const [first = -1] = ['uno', 'dos', 'tres'].map((text) => showToast({ text, action }));
    dismissToast(first);
    expect(useToasts.getState().toasts[0]).toMatchObject({ text: 'uno', closing: true });
    showToast({ text: 'cuatro', action });
    vi.advanceTimersByTime(TOAST_EXIT_MS);
    expect(useToasts.getState().toasts.map((toast) => toast.text)).toEqual([
      'dos',
      'tres',
      'cuatro',
    ]);
    // La espera alcanza para la animación de salida
    const css = readFileSync(join(process.cwd(), 'src/ui/tokens.css'), 'utf8');
    expect(TOAST_EXIT_MS).toBeGreaterThan(Number(/--enarm-t-press:\s*(\d+)ms/.exec(css)?.[1]));
  });
});
