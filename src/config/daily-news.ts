/**
 * Correo diario de novedades: sale solo, dos veces al día, a los contactos activos de la comunidad.
 * Lleva los pares que entraron desde el correo anterior y, si no entró nada, una selección de lo que hay en stock.
 * El diseño es el de siempre (cuadrícula con precios y foto grande arriba).
 */
export const dailyNews = {
  /** Interruptor general: en false la tarea programada corre pero no envía nada. */
  enabled: true,
  /** Hora de Bogotá a la que debe llegar cada correo. */
  hours: { am: 10, pm: 19 },
  /**
   * Minutos antes de la hora en que arranca la tarea programada (ver vercel.json): marca el corte de "lo que entró desde el correo anterior".
   * Vercel puede correrla hasta una hora después de lo programado; por eso arranca una hora antes y Resend entrega en punto.
   */
  leadMinutes: 60,
  /** Pares en la cuadrícula, además del par grande de arriba. */
  gridPairs: 6,
  /** Si la tarea arranca con más de estas horas de retraso, ese correo ya no sale. */
  maxLateHours: 3,
} as const;

export type NewsSlot = keyof typeof dailyNews.hours;

/**
 * Cambios de hora para un día puntual (fecha de Bogotá → hora de ese turno). Ese día el turno lo dispara la tarea
 * /api/cron/novedades/extra (ver vercel.json), no la de siempre.
 * 14 dic 2026: el dueño encendió el correo a mediodía y pidió que el de la mañana saliera a las 2 p. m. solo ese día.
 */
export const newsOverrides: Record<string, Partial<Record<NewsSlot, number>>> = {
  "2026-12-14": { am: 14 },
};
