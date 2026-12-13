import "server-only";
import { getDb } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email";
import { renderEmailHtml, renderEmailText } from "@/lib/email-templates";
import { isSendableEmail, newToken, unsubApiUrl, unsubPageUrl } from "@/lib/campaigns";
import { triviaLiveEmail, triviaSoonEmail, type ReminderInfo } from "@/lib/trivia-emails";
import { weeklyTrivia as W } from "@/config/trivia";

/**
 * Correos automáticos de la trivia semanal: uno media hora antes de abrir la sala y otro a la hora en que abre.
 *
 * La tarea programada no corre al minuto exacto, así que no los envía ella: los deja PROGRAMADOS en Resend
 * (campo scheduled_at) y Resend los entrega a la hora en punto. Se programan la misma mañana del juego; cada inscrito
 * queda marcado con el juego para que una segunda pasada no le repita los correos, y quien se inscriba después de la
 * primera pasada los recibe en la siguiente.
 */

/** Solo se programan los correos de un juego que empieza dentro de estas horas (la mañana del mismo día). */
const WINDOW_MS = 12 * 60 * 60 * 1000;
/** Inscritos por llamada a Resend: cada uno lleva 2 correos y el lote admite 100. */
const CHUNK = 50;

interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
  token: string;
  at: number;
}

type Sent = { ok: true } | { ok: false; error: string; rejected: boolean };

async function post(path: "" | "/batch", payload: unknown): Promise<Sent> {
  const single = (process.env.RESEND_API_URL || "https://api.resend.com/emails").replace(/\/$/, "");
  try {
    const res = await fetch(`${single}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30000),
    });
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => null)) as { message?: string } | null;
    return { ok: false, error: (data?.message ?? `Error ${res.status}`).slice(0, 200), rejected: res.status === 400 || res.status === 422 };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "Fallo de red.", rejected: false };
  }
}

const wire = (m: Mail) => {
  const replyTo = process.env.EMAIL_REPLY_TO;
  return {
    from: process.env.EMAIL_FROM,
    to: [m.to],
    subject: m.subject,
    html: m.html,
    text: m.text,
    scheduled_at: new Date(m.at).toISOString(),
    headers: { "List-Unsubscribe": `<${unsubApiUrl(m.token)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    ...(replyTo ? { reply_to: replyTo } : {}),
  };
};

export interface ReminderRun {
  /** por qué no se hizo nada ("" si sí se intentó) */
  skipped: string;
  gameId: number;
  /** inscritos a los que les quedaron programados los correos en esta pasada */
  people: number;
  /** correos programados en esta pasada */
  mails: number;
  /** inscritos que faltan (se reintenta en la siguiente pasada) */
  left: number;
  error: string;
}

const none = (skipped: string): ReminderRun => ({ skipped, gameId: 0, people: 0, mails: 0, left: 0, error: "" });

/** La trivia automática que sigue (sin terminar), con lo necesario para armar sus correos. */
export async function nextAutoGame(now = Date.now()): Promise<(Omit<ReminderInfo, "pass"> & { id: number }) | null> {
  const db = await getDb();
  const g = await db.execute({
    sql: "SELECT * FROM trivia_games WHERE auto = 1 AND published = 1 AND finalized = 0 AND starts_at > ? ORDER BY starts_at LIMIT 1",
    args: [now],
  });
  const row = g.rows[0];
  if (!row) return null;
  const questions = Number((await db.execute({ sql: "SELECT COUNT(*) AS n FROM trivia_questions WHERE game_id = ?", args: [Number(row.id)] })).rows[0].n);
  if (questions === 0) return null;
  const startsAt = Number(row.starts_at);
  return {
    id: Number(row.id),
    title: String(row.title),
    startsAt,
    doorsAt: startsAt - W.warmup * 60_000,
    prize: Number(row.prize),
    perfectPrize: Number(row.perfect_prize ?? 0),
    perfectCap: Number(row.perfect_cap ?? 0),
    questions,
    seconds: Number(row.seconds),
    minCorrect: Number(row.min_correct),
    maxWinners: Number(row.max_winners),
  };
}

/** Cuántos inscritos ya tienen programados los correos de un juego y cuántos faltan (para mostrarlo en el admin). */
export async function reminderCounts(gameId: number): Promise<{ done: number; left: number; off: number }> {
  const db = await getDb();
  const r = await db.execute({
    sql: `SELECT SUM(CASE WHEN mail_off = 0 AND trivia_reminded = ? THEN 1 ELSE 0 END) AS done,
                 SUM(CASE WHEN mail_off = 0 AND trivia_reminded != ? THEN 1 ELSE 0 END) AS left_n,
                 SUM(CASE WHEN mail_off = 1 THEN 1 ELSE 0 END) AS off FROM waitlist`,
    args: [gameId, gameId],
  });
  return { done: Number(r.rows[0].done ?? 0), left: Number(r.rows[0].left_n ?? 0), off: Number(r.rows[0].off ?? 0) };
}

/**
 * Deja programados en Resend los dos correos de la trivia de hoy para los inscritos que aún no los tienen.
 * `budgetMs`: tiempo máximo que puede gastar (lo que falte sale en la siguiente pasada).
 */
export async function scheduleTriviaReminders(opts: { now?: number; budgetMs?: number } = {}): Promise<ReminderRun> {
  const now = opts.now ?? Date.now();
  const deadline = Date.now() + (opts.budgetMs ?? 40_000);
  if (process.env.TRIVIA_AUTO === "0") return none("La trivia automática está en pausa (TRIVIA_AUTO=0).");
  if (!isEmailConfigured()) return none("El envío de correos no está configurado.");
  const game = await nextAutoGame(now);
  if (!game) return none("No hay trivia automática pendiente.");
  if (game.startsAt - now > WINDOW_MS) return none("La trivia todavía no es hoy: los correos se programan la misma mañana.");
  // Un correo solo se programa si su hora todavía no pasó (con un minuto de margen).
  const soonAt = game.doorsAt - W.remindBefore * 60_000;
  const withSoon = soonAt > now + 60_000;
  const withLive = game.doorsAt > now + 60_000;
  if (!withSoon && !withLive) return none("La trivia ya abrió: ya no hay correos por programar.");

  const db = await getDb();
  const out: ReminderRun = { skipped: "", gameId: game.id, people: 0, mails: 0, left: 0, error: "" };
  const mark = async (ids: number[]) => {
    if (ids.length === 0) return;
    await db.execute({ sql: `UPDATE waitlist SET trivia_reminded = ? WHERE id IN (${ids.map(() => "?").join(",")})`, args: [game.id, ...ids] });
  };

  while (Date.now() < deadline) {
    const rows = (await db.execute({
      sql: "SELECT id, email, code, mail_token FROM waitlist WHERE trivia_reminded != ? AND mail_off = 0 ORDER BY id LIMIT ?",
      args: [game.id, CHUNK],
    })).rows;
    if (rows.length === 0) break;

    const people: { id: number; mails: Mail[] }[] = [];
    const unsendable: number[] = [];
    for (const r of rows) {
      const id = Number(r.id);
      const email = String(r.email).trim();
      if (!isSendableEmail(email)) { unsendable.push(id); continue; }
      let token = String(r.mail_token ?? "");
      if (!token) {
        token = newToken();
        await db.execute({ sql: "UPDATE waitlist SET mail_token = ? WHERE id = ? AND mail_token = ''", args: [token, id] });
      }
      const info: ReminderInfo = { ...game, pass: String(r.code) };
      const build = (m: { subject: string; body: string }, at: number): Mail => {
        const url = unsubPageUrl(token);
        return { to: email, subject: m.subject, html: renderEmailHtml(m.subject, m.body, { unsubscribeUrl: url }), text: `${renderEmailText(m.body)}\n\n—\nSi ya no quieres recibir estos correos, date de baja aquí: ${url}`, token, at };
      };
      const mails: Mail[] = [];
      if (withSoon) mails.push(build(triviaSoonEmail(info, W.remindBefore), soonAt));
      if (withLive) mails.push(build(triviaLiveEmail(info), game.doorsAt));
      people.push({ id, mails });
    }
    // Direcciones que Resend no acepta: se marcan para no reintentarlas en cada pasada.
    await mark(unsendable);
    if (people.length === 0) continue;

    const all = people.flatMap((p) => p.mails);
    const r = await post("/batch", all.map(wire));
    if (r.ok) {
      await mark(people.map((p) => p.id));
      out.people += people.length;
      out.mails += all.length;
      continue;
    }
    if (!r.rejected) {
      // Límite de envíos, red caída o Resend abajo: se deja para la siguiente pasada (nada quedó a medias: el lote es todo o nada).
      out.error = r.error;
      break;
    }
    // Resend rechazó el lote entero por una dirección mala: se programan uno por uno para aislarla.
    for (const p of people) {
      let okCount = 0;
      let last: Sent = { ok: true };
      for (const m of p.mails) {
        last = await post("", wire(m));
        if (last.ok) okCount++;
        await new Promise((resolve) => setTimeout(resolve, 150));
        if (!last.ok && !last.rejected) break;
      }
      if (!last.ok && !last.rejected && okCount === 0) { out.error = last.error; break; }
      // Con al menos un correo programado (o una dirección rechazada) la persona queda marcada: mejor uno que repetidos.
      await mark([p.id]);
      if (okCount > 0) { out.people++; out.mails += okCount; }
    }
    if (out.error) break;
  }

  out.left = (await reminderCounts(game.id)).left;
  console.log(`[trivia] correos del juego ${game.id}: ${out.mails} programados para ${out.people} inscritos, faltan ${out.left}${out.error ? ` · ${out.error}` : ""}`);
  return out;
}
