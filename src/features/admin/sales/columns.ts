// Los renglones de las tablas de Ventas van centrados a lo alto, porque unos traen dos líneas y sus botones una
import type { ResultColumn } from '@/ui/components/result-table';

export const middle = <T>(columns: readonly ResultColumn<T>[]): ResultColumn<T>[] =>
  columns.map((column) => ({
    ...column,
    className: column.className ? `align-middle ${column.className}` : 'align-middle',
  }));
