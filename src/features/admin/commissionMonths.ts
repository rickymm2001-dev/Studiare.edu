// Los meses que ofrece el corte de comisiones (E2)

/** El mes con letra, de un AAAA-MM-DD */
export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('es-MX', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month.slice(0, 10)}T12:00:00Z`),
  );
}

/** Los últimos doce meses ya cerrados, del más reciente al más viejo, con su valor AAAA-MM-01 */
export function closedMonthOptions(now: Date = new Date()): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = [];
  for (let back = 1; back <= 12; back += 1) {
    const date = new Date(Date.UTC(now.getFullYear(), now.getMonth() - back, 1, 12));
    const value = `${String(date.getUTCFullYear())}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
    options.push({ value, label: monthLabel(value) });
  }
  return options;
}
