import { text } from '../courseAdminState';

/** El alias de un promotor, o la frase que dice que no tiene */
export const nameOf = (row: { alias: string | null }): string =>
  row.alias ?? text.commissions.noAlias;
