// Montos del panel de cursos. El precio lo teclea el admin y viaja tal cual a la base. Aquí solo se lee lo
// tecleado y se muestra. Ninguna cifra de precio vive en el código

/**
 * Lee un monto en pesos tecleado. Acepta punto o coma como separador, hasta dos decimales, solo dígitos y
 * mayor a cero. Devuelve null si no es válido. Sin separador de miles
 */
export function parseMoneyInput(text: string): number | null {
  const clean = text.trim().replace(/^\$\s*/, '');
  if (!/^\d{1,8}([.,]\d{1,2})?$/.test(clean)) return null;
  const value = Number(clean.replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
}

const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

/** Pesos mexicanos con IVA, con el espacio que pone Intl cambiado por uno normal para poder buscarlo */
export const formatMxn = (value: number): string =>
  money.format(value).replace(/\p{Zs}/gu, ' ');
