// Dónde recuerda este equipo las fechas importantes del alumno, y cómo se quitan. Vive aparte de studentDates.ts porque lo
// llama preferences.ts (cerrar sesión), que va en el JavaScript inicial, y lo demás no tiene por qué ir ahí

export const STUDENT_DATES_KEY = 'studiare.fechas.v1';

/** Quita las fechas de este equipo. Al cerrar sesión, al Borrar mis datos y al Eliminar mi cuenta. Nunca lanza */
export function forgetStudentDates(): void {
  try {
    localStorage.removeItem(STUDENT_DATES_KEY);
  } catch {
    // Almacenamiento bloqueado o ventana privada. No hay nada guardado que quitar
  }
}
