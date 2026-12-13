import "server-only";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { getBidder } from "@/lib/auction";
import { getDb } from "@/lib/db";

/**
 * Quién juega la trivia. La trivia es pública: no pide pase ni registro.
 *  - clave positiva: inscrito que entró con su pase (su id en la lista de espera)
 *  - clave negativa: invitado (−id de trivia_guests), reconocido por una cookie; deja su correo al final
 * Las respuestas y los créditos guardan esa clave en su columna waitlist_id.
 */
export interface TriviaPlayerInfo {
  key: number;
  /** correo del jugador; null = invitado que todavía no lo ha dejado */
  email: string | null;
  /** entró con su pase de la lista de espera */
  pass: boolean;
}

const COOKIE = "pits_juego";
const YEAR_S = 365 * 24 * 60 * 60;
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

/** El jugador de esta visita, si ya se le conoce (pase o cookie de invitado). No crea nada. */
export async function getPlayer(): Promise<TriviaPlayerInfo | null> {
  const bidder = await getBidder();
  if (bidder) return { key: bidder.id, email: bidder.email, pass: true };
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const r = await db.execute({
    sql: "SELECT g.id AS id, w.email AS email FROM trivia_guests g LEFT JOIN waitlist w ON w.id = g.waitlist_id WHERE g.token_hash = ?",
    args: [sha256(token)],
  });
  const row = r.rows[0];
  if (!row) return null;
  return { key: -Number(row.id), email: row.email === null || row.email === undefined ? null : String(row.email), pass: false };
}

/** Igual que getPlayer, pero si es la primera vez crea el invitado y le deja su cookie. Solo desde una acción del servidor. */
export async function ensurePlayer(): Promise<TriviaPlayerInfo> {
  const known = await getPlayer();
  if (known) return known;
  const token = randomBytes(32).toString("base64url");
  const db = await getDb();
  const ins = await db.execute({ sql: "INSERT INTO trivia_guests (token_hash, created_at) VALUES (?, ?)", args: [sha256(token), Date.now()] });
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: YEAR_S });
  return { key: -Number(ins.lastInsertRowid), email: null, pass: false };
}
