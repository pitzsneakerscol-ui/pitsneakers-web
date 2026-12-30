// Trivia automática, una vez al mes: el último domingo. La página crea sola ese juego con preguntas de cultura general de sneakers (no muy difíciles) del banco
// (src/data/trivia-bank.ts) y de Pitsneakers (src/lib/trivia-house.ts), y programa los dos correos de aviso.
// Para pausarla sin tocar código (juego y correos): variable de entorno TRIVIA_AUTO=0 en Vercel.
export const weeklyTrivia = {
  /** día de la semana: 0 = domingo … 4 = jueves. Se juega solo el último de cada mes. */
  weekday: 0,
  /** hora a la que abre la sala (la que se anuncia), hora de Colombia (24 h) */
  hour: 11,
  minute: 0,
  /** minutos entre que abre la sala y sale la primera pregunta: el correo de "ya abrió" alcanza a llegar */
  warmup: 5,
  /** minutos antes de abrir en que sale el primer correo */
  remindBefore: 30,
  title: "Trivia del domingo",
  questions: 10,
  /** cuántas de esas preguntas son sobre Pitsneakers */
  houseQuestions: 2,
  /** segundos que dura cada pregunta abierta */
  seconds: 15,
  /** segundos entre preguntas (se muestra la respuesta) */
  gap: 6,
  /** crédito para cada ganador, en pesos */
  prize: 20000,
  /** crédito para quien acierte todas (en vez del premio normal) */
  perfectPrize: 50000,
  /** cuántos se llevan ese bono (0 = todos los que acierten todas). Uno solo: el más rápido en acertarlas todas. */
  perfectWinners: 1,
  /** máximo de ganadores por juego (0 = sin tope): los mejores puntajes; si empatan, el más rápido */
  maxWinners: 10,
  /** aciertos mínimos para ganar (0 = todas) */
  minCorrect: 8,
};

/** Títulos de trivias automáticas de horarios anteriores: si quedó una creada sin empezar, se retira sola. */
export const retiredWeeklyTitles = ["Trivia del jueves"];
