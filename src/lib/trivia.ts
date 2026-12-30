import "server-only";
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { maskEmail } from "@/lib/auction-shared";
import { maskName, phaseAt, endsAt, openAt, type GameTiming, type TriviaGameView, type TriviaQuestionView, type TriviaResult, type TriviaState } from "@/lib/trivia-shared";
import { creditWinnerEmail } from "@/lib/trivia-emails";
import { retiredWeeklyTitles, weeklyTrivia as W } from "@/config/trivia";
import { TRIVIA_BANK, TRIVIA_EASY, type BankQuestion } from "@/data/trivia-bank";
import { houseQuestions } from "@/lib/trivia-house";
import { joinWaitlist } from "@/lib/waitlist";

/**
 * Las respuestas y los créditos guardan en waitlist_id la clave del jugador: positiva = inscrito con pase (id de la lista
 * de espera); negativa = invitado (−id de trivia_guests). Estas dos piezas sacan su correo en una consulta
 * (null = invitado que aún no lo ha dejado).
 */
export const playerJoin = (col: string): string =>
  `LEFT JOIN waitlist w ON w.id = ${col} LEFT JOIN trivia_guests tg ON tg.id = -${col} LEFT JOIN waitlist gw ON gw.id = tg.waitlist_id LEFT JOIN trivia_names tn ON tn.player_key = ${col}`;
export const PLAYER_EMAIL = "COALESCE(w.email, gw.email)";
/** Nombre que escribió el jugador antes de empezar (null en partidas anteriores a pedirlo). */
export const PLAYER_NAME = "tn.name";

/** Nombre con el que juega esta clave (null si aún no lo ha escrito). */
export async function playerName(key: number): Promise<string | null> {
  if (key === 0) return null;
  const db = await getDb();
  const r = await db.execute({ sql: "SELECT name FROM trivia_names WHERE player_key = ?", args: [key] });
  return r.rows[0] ? String(r.rows[0].name) : null;
}

/** Guarda el nombre del jugador (se le pide una vez, antes de jugar). */
export async function savePlayerName(key: number, name: string): Promise<void> {
  const db = await getDb();
  await db.execute({ sql: "INSERT INTO trivia_names (player_key, name, created_at) VALUES (?, ?, ?) ON CONFLICT(player_key) DO UPDATE SET name = excluded.name", args: [key, name, Date.now()] });
}

/** Hora del servidor (las páginas no pueden llamar Date.now() directamente al renderizar). */
export const triviaNow = (): number => Date.now();

const toView = (r: Record<string, unknown>, total: number): TriviaGameView => ({
  id: Number(r.id),
  title: String(r.title),
  startsAt: Number(r.starts_at),
  seconds: Number(r.seconds),
  gap: Number(r.gap),
  prize: Number(r.prize),
  perfectPrize: Number(r.perfect_prize ?? 0),
  perfectCap: Number(r.perfect_cap ?? 0),
  maxWinners: Number(r.max_winners),
  total,
});

async function questionCount(gameId: number): Promise<number> {
  const db = await getDb();
  const r = await db.execute({ sql: "SELECT COUNT(*) AS n FROM trivia_questions WHERE game_id = ?", args: [gameId] });
  return Number(r.rows[0].n);
}

/* ---------- Trivia semanal automática ---------- */

const BOGOTA = "America/Bogota";
const dayInfo = (ms: number): { date: string; weekday: number } => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: BOGOTA, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(String(parts.weekday));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, weekday: wd };
};

/** Si ese momento cae en el último domingo (o el día que diga la configuración) de su mes, en Colombia. */
export const isTriviaDay = (ms: number): boolean => {
  const { date, weekday } = dayInfo(ms);
  return weekday === W.weekday && dayInfo(ms + 7 * 86_400_000).date.slice(0, 7) !== date.slice(0, 7);
};

/** Próxima trivia automática (la del último domingo del mes) que todavía no ha terminado: la hora de la primera pregunta (la sala abre `warmup` minutos antes). */
export function nextWeeklyStart(now: number): number {
  const duration = (W.seconds + W.gap) * W.questions * 1000;
  // Entre dos últimos domingos hay como mucho 35 días.
  for (let k = 0; k <= 36; k++) {
    if (!isTriviaDay(now + k * 86_400_000)) continue;
    const { date } = dayInfo(now + k * 86_400_000);
    const start = Date.parse(`${date}T${String(W.hour).padStart(2, "0")}:${String(W.minute).padStart(2, "0")}:00-05:00`) + W.warmup * 60_000;
    if (start + duration > now) return start;
  }
  return now + 28 * 86_400_000;
}

const hashKey = (s: string): string => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

let lastEnsure = 0;

/** Crea sola la próxima trivia semanal (con preguntas fáciles que no se hayan usado hace poco). Se llama al abrir la trivia, el panel y la tarea diaria. */
export async function ensureWeeklyGame(): Promise<void> {
  if (process.env.TRIVIA_AUTO === "0") return;
  const now = Date.now();
  if (now - lastEnsure < 60_000) return;
  lastEnsure = now;
  try {
    const db = await getDb();
    const start = nextWeeklyStart(now);
    // Si cambió el día de la trivia, la que había quedado creada para el horario viejo se retira (solo si no ha empezado y nadie jugó).
    if (retiredWeeklyTitles.length) {
      const marks = retiredWeeklyTitles.map(() => "?").join(",");
      const old = await db.execute({
        sql: `SELECT id FROM trivia_games WHERE title IN (${marks}) AND auto = 0 AND finalized = 0 AND starts_at > ? AND starts_at != ?
              AND id NOT IN (SELECT DISTINCT game_id FROM trivia_answers)`,
        args: [...retiredWeeklyTitles, now, start],
      });
      for (const o of old.rows) {
        await db.execute({ sql: "DELETE FROM trivia_questions WHERE game_id = ?", args: [Number(o.id)] });
        await db.execute({ sql: "DELETE FROM trivia_games WHERE id = ?", args: [Number(o.id)] });
        console.log(`[trivia] se retiró la trivia automática del horario anterior (juego ${Number(o.id)})`);
      }
    }
    // Antes era cada domingo: la que quedó creada sola para un domingo que no es el último del mes también se retira
    // (misma hora de siempre, sin empezar y sin respuestas; una a la que se le cambió la hora a mano no se toca).
    const clock = (ms: number) => (((ms - start) % 86_400_000) + 86_400_000) % 86_400_000;
    const extra = await db.execute({
      sql: `SELECT id, starts_at FROM trivia_games WHERE auto = 1 AND title = ? AND finalized = 0 AND starts_at > ? AND starts_at != ?
            AND id NOT IN (SELECT DISTINCT game_id FROM trivia_answers)`,
      args: [W.title, now, start],
    });
    for (const g of extra.rows) {
      const at = Number(g.starts_at);
      if (clock(at) !== 0 || dayInfo(at).weekday !== W.weekday || isTriviaDay(at)) continue;
      await db.execute({ sql: "DELETE FROM trivia_questions WHERE game_id = ?", args: [Number(g.id)] });
      await db.execute({ sql: "DELETE FROM trivia_games WHERE id = ?", args: [Number(g.id)] });
      console.log(`[trivia] se retiró la trivia de un domingo que no es el último del mes (juego ${Number(g.id)})`);
    }
    const ins = await db.execute({
      sql: "INSERT OR IGNORE INTO trivia_games (title, starts_at, seconds, gap, prize, perfect_prize, perfect_cap, max_winners, min_correct, published, auto, created_at) VALUES (?,?,?,?,?,?,?,?,?,1,1,?)",
      args: [W.title, start, W.seconds, W.gap, W.prize, W.perfectPrize, W.perfectWinners, W.maxWinners, W.minCorrect, now],
    });
    if (ins.rowsAffected === 0) {
      await refreshWeeklyQuestions(start, now);
      return;
    }
    const house = Math.min(W.houseQuestions, W.questions);
    await fillFromBank(Number(ins.lastInsertRowid), [
      { pool: await houseQuestions(), count: house },
      { pool: TRIVIA_EASY, count: W.questions - house },
    ]);
  } catch (e) {
    console.error("[trivia] no se pudo crear la trivia semanal:", e);
  }
}

/**
 * Si el banco cambió después de crear la próxima trivia semanal, cambia las preguntas que ya no están en el banco de la
 * semanal por otras que sí. Solo antes de que abra la sala y si nadie ha respondido; las que se escribieron a mano en el
 * panel (sin clave de banco) no se tocan. Devuelve cuántas cambió.
 */
export async function refreshWeeklyQuestions(start: number, now: number): Promise<number> {
  if (now >= start - W.warmup * 60_000) return 0;
  const db = await getDb();
  const g = await db.execute({
    sql: `SELECT id FROM trivia_games WHERE starts_at = ? AND auto = 1 AND finalized = 0
          AND id NOT IN (SELECT DISTINCT game_id FROM trivia_answers)`,
    args: [start],
  });
  if (g.rows.length === 0) return 0;
  const gameId = Number(g.rows[0].id);
  const rows = (await db.execute({ sql: "SELECT id, bank_key FROM trivia_questions WHERE game_id = ? ORDER BY position, id", args: [gameId] })).rows;
  const keyed = (pool: BankQuestion[]) => pool.map((q) => ({ q, key: hashKey(q[0]) }));
  const easy = keyed(TRIVIA_EASY);
  const valid = new Set([...easy, ...keyed(await houseQuestions())].map((b) => b.key));
  const stale = rows.filter((r) => String(r.bank_key) !== "" && !valid.has(String(r.bank_key)));
  if (stale.length === 0) return 0;
  const inGame = new Set(rows.map((r) => String(r.bank_key)));
  const used = await db.execute("SELECT bank_key FROM trivia_questions WHERE bank_key != '' ORDER BY id DESC LIMIT 600");
  const recent = new Set(used.rows.map((r) => String(r.bank_key)));
  const free = easy.filter((b) => !inGame.has(b.key));
  const picks = [...shuffled(free.filter((b) => !recent.has(b.key))), ...shuffled(free.filter((b) => recent.has(b.key)))];
  let changed = 0;
  for (const r of stale) {
    const pick = picks[changed];
    if (!pick) break;
    const options = shuffled([pick.q[1], ...pick.q[2]]);
    await db.execute({
      sql: "UPDATE trivia_questions SET text = ?, options = ?, correct = ?, bank_key = ? WHERE id = ?",
      args: [pick.q[0], JSON.stringify(options), options.indexOf(pick.q[1]), pick.key, Number(r.id)],
    });
    changed++;
  }
  console.log(`[trivia] se cambiaron ${changed} preguntas de la trivia semanal (juego ${gameId}) por el banco nuevo`);
  return changed;
}

/**
 * Pone en un juego preguntas que no se hayan usado hace poco: de cada grupo saca las que se piden (si un grupo se agota,
 * reutiliza primero las que se usaron hace más tiempo). Al final se mezclan todas.
 */
async function fillFromBank(gameId: number, parts: { pool: BankQuestion[]; count: number }[]): Promise<void> {
  const db = await getDb();
  const used = await db.execute("SELECT bank_key FROM trivia_questions WHERE bank_key != '' ORDER BY id DESC LIMIT 600");
  const recency = [...new Set(used.rows.map((r) => String(r.bank_key)))]; // más recientes primero
  const picked: { q: BankQuestion; key: string }[] = [];
  for (const part of parts) {
    const taken = new Set(picked.map((p) => p.key));
    const bank = part.pool.map((q) => ({ q, key: hashKey(q[0]) })).filter((b) => !taken.has(b.key));
    const fresh = bank.filter((b) => !recency.includes(b.key));
    const oldFirst = bank.filter((b) => recency.includes(b.key)).sort((a, b) => recency.indexOf(b.key) - recency.indexOf(a.key));
    picked.push(...[...shuffled(fresh), ...oldFirst].slice(0, Math.max(0, part.count)));
  }
  let position = 0;
  for (const { q, key } of shuffled(picked)) {
    const options = shuffled([q[1], ...q[2]]);
    await db.execute({
      sql: "INSERT INTO trivia_questions (game_id, position, text, options, correct, bank_key) VALUES (?,?,?,?,?,?)",
      args: [gameId, position++, q[0], JSON.stringify(options), options.indexOf(q[1]), key],
    });
  }
}

/** Crea un juego que empieza en unos minutos, con preguntas del banco. Para lanzar una trivia "ahora" sin esperar a la semanal. */
export async function createQuickGame(opts: { title: string; inMinutes: number; count: number; seconds: number }): Promise<number> {
  const db = await getDb();
  const now = Date.now();
  const count = Math.max(3, Math.min(30, Math.round(opts.count)));
  const ins = await db.execute({
    sql: "INSERT INTO trivia_games (title, starts_at, seconds, gap, prize, perfect_prize, perfect_cap, max_winners, min_correct, published, created_at) VALUES (?,?,?,?,?,?,?,?,?,1,?)",
    args: [opts.title, now + Math.max(1, opts.inMinutes) * 60_000, opts.seconds, W.gap, W.prize, W.perfectPrize, W.perfectWinners, W.maxWinners, Math.min(W.minCorrect, count), now],
  });
  const gameId = Number(ins.lastInsertRowid);
  await fillFromBank(gameId, [{ pool: TRIVIA_BANK, count }]);
  return gameId;
}

/** Tiempo que se sigue mostrando el resultado de un juego terminado, y qué tan cerca debe estar el siguiente para taparlo. */
const RESULTS_MS = 12 * 60 * 60 * 1000;
const SOON_MS = 60 * 60 * 1000;

/** El juego que ven los jugadores: el que está en curso o por empezar; recién terminado uno, su resultado. */
export async function getActiveGame(): Promise<(TriviaGameView & { minCorrect: number; finalized: boolean }) | null> {
  await ensureWeeklyGame();
  const db = await getDb();
  const r = await db.execute("SELECT * FROM trivia_games WHERE published = 1 ORDER BY starts_at");
  if (r.rows.length === 0) return null;
  const now = Date.now();
  let last: { row: Record<string, unknown>; total: number; end: number } | null = null; // el último ya terminado
  let next: { row: Record<string, unknown>; total: number; start: number } | null = null; // el que está en curso o por empezar
  for (const row of r.rows) {
    const total = await questionCount(Number(row.id));
    if (total === 0) continue;
    const g = toView(row, total);
    if (endsAt(g) > now) { next = { row, total, start: g.startsAt }; break; }
    last = { row, total, end: endsAt(g) };
  }
  // El juego que acaba de terminar se sigue mostrando un rato (resultado y premio), aunque ya exista el de la próxima
  // semana; solo cede el puesto si otro juego está en curso o empieza pronto.
  const showLast = last !== null && (next === null || (now - last.end < RESULTS_MS && next.start - now > SOON_MS));
  const pick = showLast ? last : next;
  if (!pick) return null;
  return { ...toView(pick.row, pick.total), minCorrect: Number(pick.row.min_correct), finalized: Number(pick.row.finalized) === 1 };
}

async function questionAt(gameId: number, index: number): Promise<(TriviaQuestionView & { correct: number }) | null> {
  const db = await getDb();
  const r = await db.execute({ sql: "SELECT id, text, options, correct FROM trivia_questions WHERE game_id = ? ORDER BY position, id LIMIT 1 OFFSET ?", args: [gameId, index] });
  const x = r.rows[0];
  if (!x) return null;
  return { id: Number(x.id), text: String(x.text), options: JSON.parse(String(x.options)) as string[], correct: Number(x.correct) };
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => "CRED-" + Array.from(randomBytes(7), (b) => ALPHABET[b % ALPHABET.length]).join("");

/** Cierra el juego: calcula quién ganó y le crea su código de crédito (una sola vez, aunque lo pidan varios a la vez). */
export async function finalizeGame(gameId: number): Promise<void> {
  const db = await getDb();
  const g = await db.execute({ sql: "SELECT * FROM trivia_games WHERE id = ?", args: [gameId] });
  const row = g.rows[0];
  if (!row) return;
  const claim = await db.execute({ sql: "UPDATE trivia_games SET finalized = 1 WHERE id = ? AND finalized = 0", args: [gameId] });
  if (claim.rowsAffected === 0) return;

  const total = await questionCount(gameId);
  const required = Number(row.min_correct) > 0 ? Math.min(Number(row.min_correct), total) : total;
  const agg = await db.execute({
    sql: "SELECT waitlist_id, SUM(correct) AS c, SUM(ms) AS t FROM trivia_answers WHERE game_id = ? GROUP BY waitlist_id",
    args: [gameId],
  });
  let ranked = agg.rows
    .map((x) => ({ id: Number(x.waitlist_id), c: Number(x.c), t: Number(x.t) }))
    .filter((x) => x.c >= required)
    .sort((a, b) => b.c - a.c || a.t - b.t);
  const cap = Number(row.max_winners);
  if (cap > 0) ranked = ranked.slice(0, cap);

  const perfectPrize = Number(row.perfect_prize ?? 0);
  const perfectCap = Number(row.perfect_cap ?? 0);
  let perfects = 0;
  // Van del mejor al último: más aciertos y, si empatan, el más rápido.
  for (const w of ranked) {
    const code = newCode();
    // Quien acierta todas se lleva el bono (en vez del premio normal), si el juego tiene uno. Con tope, solo los más
    // rápidos en lograrlo; los demás que acertaron todas reciben el premio normal.
    const perfect = perfectPrize > 0 && total > 0 && w.c >= total && (perfectCap === 0 || perfects < perfectCap);
    if (perfect) perfects++;
    const amount = perfect ? perfectPrize : Number(row.prize);
    await db.execute({ sql: "INSERT INTO credit_codes (code, amount, waitlist_id, game_id, created_at) VALUES (?, ?, ?, ?, ?)", args: [code, amount, w.id, gameId, Date.now()] });
    if (isEmailConfigured()) {
      // Un invitado que aún no ha dejado su correo recibe el código cuando lo deje (attachGuestEmail).
      const e = await db.execute({ sql: `SELECT ${PLAYER_EMAIL} AS email FROM (SELECT ? AS k) x ${playerJoin("x.k")}`, args: [w.id] });
      const to = e.rows[0] && e.rows[0].email !== null ? String(e.rows[0].email) : "";
      if (to) {
        const { subject, body } = creditWinnerEmail({ code, amount, title: String(row.title), perfect });
        void sendEmail({ to, subject, body }).catch(() => undefined);
      }
    }
  }
}

/**
 * Resultado final del juego para un jugador (y el podio con correos enmascarados). El invitado que no ha dejado su correo
 * solo ve cuántas acertó: su puesto, si ganó y el podio aparecen cuando lo deja.
 */
async function resultFor(game: TriviaGameView & { minCorrect: number }, key: number, hasEmail: boolean): Promise<TriviaResult> {
  const db = await getDb();
  const total = game.total;
  const required = game.minCorrect > 0 ? Math.min(game.minCorrect, total) : total;
  const agg = await db.execute({
    sql: `SELECT a.waitlist_id AS id, ${PLAYER_EMAIL} AS email, ${PLAYER_NAME} AS name, SUM(a.correct) AS c, SUM(a.ms) AS t
          FROM trivia_answers a ${playerJoin("a.waitlist_id")} WHERE a.game_id = ? GROUP BY a.waitlist_id`,
    args: [game.id],
  });
  const ranked = agg.rows
    .map((x) => ({ id: Number(x.id), who: x.name !== null ? maskName(String(x.name)) : x.email === null ? "Invitado" : maskEmail(String(x.email)), c: Number(x.c), t: Number(x.t) }))
    .sort((a, b) => b.c - a.c || a.t - b.t);
  const mineIdx = key === 0 ? -1 : ranked.findIndex((x) => x.id === key);
  const mine = mineIdx >= 0 ? ranked[mineIdx] : null;
  if (!hasEmail) return { correct: mine?.c ?? 0, total, required, rank: null, winner: false, code: null, amount: null, top: [], needsEmail: true, played: mine !== null };
  const codes = await db.execute({ sql: "SELECT waitlist_id, code, amount FROM credit_codes WHERE game_id = ?", args: [game.id] });
  const prizeOf = new Map(codes.rows.map((x) => [Number(x.waitlist_id), Number(x.amount)]));
  const codeRow = { rows: codes.rows.filter((x) => Number(x.waitlist_id) === key) };
  return {
    needsEmail: false,
    played: mine !== null,
    correct: mine?.c ?? 0,
    total,
    required,
    rank: mineIdx >= 0 ? mineIdx + 1 : null,
    winner: codeRow.rows.length > 0,
    code: codeRow.rows[0] ? String(codeRow.rows[0].code) : null,
    amount: codeRow.rows[0] ? Number(codeRow.rows[0].amount) : null,
    top: ranked.slice(0, 10).map((x) => ({ who: x.who, correct: x.c, seconds: Math.round(x.t / 100) / 10, prize: prizeOf.get(x.id) ?? null, me: x.id === key })),
  };
}

/** Foto del juego para un jugador: solo se entrega la pregunta que está abierta (y la respuesta correcta cuando ya se cerró). */
export async function getState(player: { key: number; email: string | null } | null): Promise<TriviaState> {
  const now = Date.now();
  // Quien aún no ha respondido nada no tiene clave: 0 no coincide con ningún jugador.
  const waitlistId = player?.key ?? 0;
  const game = await getActiveGame();
  const empty: TriviaState = { now, game: null, phase: "lobby", index: -1, until: null, question: null, mine: null, correct: null, score: 0, named: (await playerName(waitlistId)) !== null, result: null };
  if (!game) return empty;
  const timing: GameTiming = game;
  const ph = phaseAt(timing, now);
  const db = await getDb();
  const base: TriviaState = { ...empty, game: { id: game.id, title: game.title, startsAt: game.startsAt, seconds: game.seconds, gap: game.gap, prize: game.prize, perfectPrize: game.perfectPrize, perfectCap: game.perfectCap, maxWinners: game.maxWinners, total: game.total }, phase: ph.phase, index: ph.index, until: ph.until };

  // Aciertos en preguntas ya cerradas.
  const closedIdx = ph.phase === "open" ? ph.index : ph.phase === "reveal" ? ph.index + 1 : ph.phase === "ended" ? game.total : 0;
  if (closedIdx > 0) {
    const qs = await db.execute({ sql: "SELECT id FROM trivia_questions WHERE game_id = ? ORDER BY position, id LIMIT ?", args: [game.id, closedIdx] });
    const ids = qs.rows.map((x) => Number(x.id));
    if (ids.length) {
      const score = await db.execute({
        sql: `SELECT COALESCE(SUM(correct), 0) AS c FROM trivia_answers WHERE waitlist_id = ? AND question_id IN (${ids.map(() => "?").join(",")})`,
        args: [waitlistId, ...ids],
      });
      base.score = Number(score.rows[0].c);
    }
  }

  if (ph.phase === "open" || ph.phase === "reveal") {
    const q = await questionAt(game.id, ph.index);
    if (q) {
      const mine = await db.execute({ sql: "SELECT choice FROM trivia_answers WHERE question_id = ? AND waitlist_id = ?", args: [q.id, waitlistId] });
      base.mine = mine.rows[0] ? Number(mine.rows[0].choice) : null;
      base.question = { id: q.id, text: q.text, options: q.options };
      if (ph.phase === "reveal") base.correct = q.correct;
    }
  }
  if (ph.phase === "ended") {
    if (!game.finalized) await finalizeGame(game.id);
    base.result = await resultFor(game, waitlistId, !!player?.email);
  }
  return base;
}

export type AnswerResult = { ok: true } | { ok: false; error: string };

/** Guarda la respuesta de un jugador (`waitlistId` es su clave: inscrito con pase o invitado). */
export async function recordAnswer(waitlistId: number, questionId: number, choice: number): Promise<AnswerResult> {
  if (!Number.isInteger(choice) || choice < 0 || choice > 3) return { ok: false, error: "Respuesta no válida." };
  const game = await getActiveGame();
  if (!game) return { ok: false, error: "No hay juego en curso." };
  const now = Date.now();
  const ph = phaseAt(game, now);
  if (ph.phase !== "open") return { ok: false, error: "Se acabó el tiempo de esta pregunta." };
  const q = await questionAt(game.id, ph.index);
  if (!q || q.id !== Number(questionId)) return { ok: false, error: "Esa pregunta ya cerró." };
  const db = await getDb();
  const ms = Math.max(0, now - openAt(game, ph.index));
  const r = await db.execute({
    sql: "INSERT OR IGNORE INTO trivia_answers (game_id, question_id, waitlist_id, choice, correct, ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    args: [game.id, q.id, waitlistId, choice, choice === q.correct ? 1 : 0, ms, now],
  });
  return r.rowsAffected > 0 ? { ok: true } : { ok: false, error: "Ya respondiste esta pregunta." };
}

/**
 * Un invitado deja su correo al final: entra a la lista de correos y queda unido a su partida (una sola vez).
 * Si había ganado, en ese momento le llega su código. Devuelve false si ese invitado ya tenía correo.
 */
export async function attachGuestEmail(guestId: number, email: string): Promise<boolean> {
  const db = await getDb();
  const g = await db.execute({ sql: "SELECT waitlist_id FROM trivia_guests WHERE id = ?", args: [guestId] });
  if (!g.rows[0] || g.rows[0].waitlist_id !== null) return false;
  await joinWaitlist(email);
  const w = await db.execute({ sql: "SELECT id FROM waitlist WHERE email = ?", args: [email] });
  if (!w.rows[0]) throw new Error("No se pudo guardar el correo del invitado.");
  const link = await db.execute({ sql: "UPDATE trivia_guests SET waitlist_id = ? WHERE id = ? AND waitlist_id IS NULL", args: [Number(w.rows[0].id), guestId] });
  if (link.rowsAffected === 0) return false;
  if (!isEmailConfigured()) return true;
  const won = await db.execute({
    sql: "SELECT c.code, c.amount, g.title, g.prize, g.perfect_prize FROM credit_codes c JOIN trivia_games g ON g.id = c.game_id WHERE c.waitlist_id = ? AND c.used_at IS NULL",
    args: [-guestId],
  });
  for (const c of won.rows) {
    const amount = Number(c.amount);
    const perfect = Number(c.perfect_prize ?? 0) > 0 && amount === Number(c.perfect_prize) && amount !== Number(c.prize);
    const { subject, body } = creditWinnerEmail({ code: String(c.code), amount, title: String(c.title), perfect });
    const sent = await sendEmail({ to: email, subject, body });
    if (!sent.ok) console.error("[trivia] no salió el correo del ganador invitado:", sent.error);
  }
  return true;
}

/* ---------- Crédito (códigos de premio) ---------- */

const HOLD_MS = 2 * 60 * 60 * 1000;

export interface CreditCheck {
  ok: boolean;
  error?: string;
  amount?: number;
}

/** ¿Sirve este código para esta compra? Es personal: debe usarse con el correo del ganador (el de su pase o el que dejó al final). */
export async function checkCredit(code: string, email: string, ref: string): Promise<CreditCheck> {
  const db = await getDb();
  const r = await db.execute({
    sql: `SELECT c.id, c.amount, c.used_at, c.reserved_ref, c.reserved_at, ${PLAYER_EMAIL} AS email
          FROM credit_codes c ${playerJoin("c.waitlist_id")} WHERE c.code = ?`,
    args: [code.trim().toUpperCase()],
  });
  const x = r.rows[0];
  if (!x) return { ok: false, error: "Ese código no existe. Revisa que esté bien escrito." };
  if (x.used_at !== null) return { ok: false, error: "Ese código ya se usó." };
  if (x.email === null) return { ok: false, error: "Ese código aún no está activo: abre la trivia y deja tu correo para activarlo." };
  if (String(x.email).toLowerCase() !== email.trim().toLowerCase()) return { ok: false, error: "Ese código es personal: úsalo con el correo que dejaste en la trivia." };
  const held = x.reserved_at !== null && Date.now() - Number(x.reserved_at) < HOLD_MS && String(x.reserved_ref) !== ref;
  if (held) return { ok: false, error: "Ese código está en otra compra en proceso. Intenta en un rato." };
  return { ok: true, amount: Number(x.amount) };
}

export async function reserveCredit(code: string, ref: string): Promise<void> {
  const db = await getDb();
  await db.execute({ sql: "UPDATE credit_codes SET reserved_ref = ?, reserved_at = ? WHERE code = ? AND used_at IS NULL", args: [ref, Date.now(), code.trim().toUpperCase()] });
}

/** Se llama cuando Wompi confirma el pago: el crédito queda gastado. */
export async function consumeCredit(code: string, ref: string): Promise<void> {
  if (!code) return;
  const db = await getDb();
  await db.execute({ sql: "UPDATE credit_codes SET used_at = ?, used_ref = ? WHERE code = ? AND used_at IS NULL", args: [Date.now(), ref, code.trim().toUpperCase()] });
}
