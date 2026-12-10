// El archivo para la transferencia del corte (E2). Solo nombre del promotor, monto y concepto. Nunca una cuenta
// bancaria, que no se guarda en la app. Una celda que empieza con = + - @ se neutraliza con un apóstrofo para que una
// hoja de cálculo no la lea como fórmula, porque el alias lo escribe cada persona

const FORMULA_START = /^[=+\-@\t\r]/;

/** Una celda lista para CSV. Entre comillas si lleva coma, comillas o salto de línea */
export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export interface TransferRow {
  name: string;
  /** Id del promotor (se muestran sus primeros 8 caracteres) y su correo, para no pagarle a un alias repetido */
  promoterId: string;
  email: string;
  amountMxn: number;
}

/** El id corto del promotor, sus primeros 8 caracteres */
export const shortId = (id: string): string => id.slice(0, 8);

/** Monto con dos decimales y punto, sin separador de miles ni signo de pesos, como lo lee el banco */
export const csvAmount = (value: number): string => value.toFixed(2);

/** El CSV completo, con encabezado. Los renglones sin nada que pagar no entran. Termina con salto de línea */
export function buildTransferCsv(
  rows: readonly TransferRow[],
  header: readonly [string, string, string, string, string],
  concept: string,
): string {
  const lines = [header.map(csvCell).join(',')];
  for (const row of rows) {
    if (row.amountMxn <= 0) continue;
    lines.push(
      [
        csvCell(row.name),
        csvCell(shortId(row.promoterId)),
        csvCell(row.email),
        csvAmount(row.amountMxn),
        csvCell(concept),
      ].join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}
