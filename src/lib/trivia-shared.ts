// Tiempos y tipos de la trivia en vivo. Los usan el navegador (cuenta regresiva) y el servidor (decisión final).

export interface GameTiming {
  startsAt: number;
  /** segundos que dura cada pregunta abierta */
  seconds: number;
  /** segundos entre preguntas (se muestra la respuesta correcta) */
  gap: number;
  total: number;
}

export type Phase = "lobby" | "open" | "reveal" | "ended";

export interface PhaseInfo {
  phase: Phase;
  /** pregunta actual (0, 1, 2…); -1 en la sala de espera */
  index: number;
  /** momento (ms) en que cambia la fase; null cuando el juego terminó */
  until: number | null;
}

export const slotMs = (g: GameTiming): number => (g.seconds + g.gap) * 1000;
export const openAt = (g: GameTiming, index: number): number => g.startsAt + index * slotMs(g);
export const endsAt = (g: GameTiming): number => g.startsAt + g.total * slotMs(g);

/** En qué fase está el juego a una hora dada: espera → pregunta abierta → respuesta → siguiente… → terminado. */
export function phaseAt(g: GameTiming, now: number): PhaseInfo {
  if (now < g.startsAt) return { phase: "lobby", index: -1, until: g.startsAt };
  const t = now - g.startsAt;
  const i = Math.floor(t / slotMs(g));
  if (i >= g.total) return { phase: "ended", index: g.total - 1, until: null };
  const within = t - i * slotMs(g);
  if (within < g.seconds * 1000) return { phase: "open", index: i, until: openAt(g, i) + g.seconds * 1000 };
  return { phase: "reveal", index: i, until: openAt(g, i + 1) };
}

export interface TriviaGameView extends GameTiming {
  id: number;
  title: string;
  prize: number;
  /** crédito para quien acierta todas (0 = igual al premio) */
  perfectPrize: number;
  /** cuántos se llevan ese bono (0 = todos los que acierten todas) */
  perfectCap: number;
  maxWinners: number;
}

/** El nombre de un jugador como sale en la lista pública: tapado ("Santiago Rueda" → "Sa*** R."). */
export function maskName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "Jugador";
  const first = Array.from(words[0]).slice(0, 2).join("");
  const last = words.length > 1 ? ` ${Array.from(words[words.length - 1])[0].toUpperCase()}.` : "";
  return `${first}***${last}`;
}

/** Deja el nombre listo para guardar: sin espacios de más ni símbolos raros. Devuelve "" si no sirve. */
export function cleanName(raw: string): string {
  const name = String(raw ?? "").replace(/[^\p{L}\p{N} .'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 30).trim();
  return Array.from(name.replace(/[^\p{L}]/gu, "")).length >= 2 ? name : "";
}

export interface TriviaQuestionView {
  id: number;
  text: string;
  options: string[];
}

export interface TriviaResult {
  /** invitado que aún no deja su correo: solo ve sus aciertos (puesto, premio y podio salen cuando lo deja) */
  needsEmail: boolean;
  /** respondió al menos una pregunta de este juego */
  played: boolean;
  correct: number;
  total: number;
  required: number;
  rank: number | null;
  winner: boolean;
  code: string | null;
  /** valor del crédito que ganó (null si no ganó) */
  amount: number | null;
  /** los mejores, con el nombre tapado; prize = crédito que ganó (null si no ganó); me = soy yo */
  top: { who: string; correct: number; seconds: number; prize: number | null; me: boolean }[];
}

export interface TriviaState {
  now: number;
  game: TriviaGameView | null;
  phase: Phase;
  index: number;
  until: number | null;
  question: TriviaQuestionView | null;
  /** mi respuesta a la pregunta actual (null si no he respondido) */
  mine: number | null;
  /** índice de la opción correcta (solo cuando ya se cerró la pregunta) */
  correct: number | null;
  /** aciertos míos en las preguntas ya cerradas */
  score: number;
  /** ya escribí mi nombre (se pide antes de jugar) */
  named: boolean;
  result: TriviaResult | null;
}
