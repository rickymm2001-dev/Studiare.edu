/**
 * Lo que se sabe de las tarjetas de hoy y de mañana. Lo usan Inicio, Repasar y el resumen de la sesión. Los renglones de
 * «Lo que sigue», que antes se armaban aquí, se quitaron con el Inicio de la lámina 9 (28 de diciembre de 2026).
 * Umbrales. 10 tarjetas ya programadas para pronosticar mañana (TOMORROW_MIN_SCHEDULED)
 */

/** Tarjetas ya estudiadas, con su fecha de repaso, que hacen falta para decir cuántas vencen mañana */
export const TOMORROW_MIN_SCHEDULED = 10;

export interface NextUpCards {
  /** Tarjetas activas que ya tienen una fecha de repaso */
  scheduled: number;
  /** Vencidas hoy, acumuladas, de forecastDue */
  dueToday: number;
  /** Vencidas hasta el fin de mañana, acumuladas, de forecastDue */
  dueTomorrow: number;
}
