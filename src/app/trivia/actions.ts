"use server";

import { clientIp, rateLimitHit } from "@/lib/auth";
import { isDbConfigured } from "@/lib/db";
import { isEmail } from "@/lib/reseller-shared";
import { attachGuestEmail, playerName, recordAnswer, savePlayerName } from "@/lib/trivia";
import { ensurePlayer, getPlayer } from "@/lib/trivia-player";
import { cleanName } from "@/lib/trivia-shared";

const HOUR = 60 * 60 * 1000;

/**
 * Antes de jugar, cada quien escribe su nombre (sale tapado en la lista final). La trivia es pública: quien llega por
 * primera vez queda como invitado y una cookie lo reconoce en las siguientes.
 */
export async function enterName(nameRaw: string): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!isDbConfigured()) return { ok: false, error: "La trivia aún no está disponible." };
    const name = cleanName(nameRaw);
    if (!name) return { ok: false, error: "Escribe tu nombre (mínimo 2 letras)." };
    if (!(await getPlayer()) && !(await rateLimitHit(`trivia:nuevos:${await clientIp()}`, 300, HOUR))) return { ok: false, error: "Hay demasiados jugadores nuevos desde esta red. Intenta en un rato." };
    const player = await ensurePlayer();
    await savePlayerName(player.key, name);
    return { ok: true };
  } catch (e) {
    console.error("[trivia] nombre:", e);
    return { ok: false, error: "No pudimos guardar tu nombre. Intenta de nuevo." };
  }
}

/** Guarda la respuesta del jugador. El servidor decide si llegó a tiempo y si es correcta. */
export async function answerQuestion(questionId: number, choice: number): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!isDbConfigured()) return { ok: false, error: "La trivia aún no está disponible." };
    const player = await getPlayer();
    if (!player || (await playerName(player.key)) === null) return { ok: false, error: "Primero escribe tu nombre para jugar." };
    if (!(await rateLimitHit(`trivia:${player.key}`, 60, 60 * 1000))) return { ok: false, error: "Vas muy rápido." };
    const r = await recordAnswer(player.key, Number(questionId), Number(choice));
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  } catch (e) {
    console.error("[trivia] responder:", e);
    return { ok: false, error: "No se pudo guardar tu respuesta." };
  }
}

/**
 * Al final, el invitado deja su correo: con eso ve la lista de ganadores y si ganó (y le llega el código), y queda en la
 * lista de correos de Pitsneakers. `website` es un campo trampa: los bots lo llenan, las personas no lo ven.
 */
export async function leaveEmail(emailRaw: string, website: string): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!isDbConfigured()) return { ok: false, error: "La trivia aún no está disponible." };
    if (String(website ?? "") !== "") return { ok: true };
    const email = String(emailRaw ?? "").trim().toLowerCase().slice(0, 120);
    if (!isEmail(email)) return { ok: false, error: "Escribe un correo válido, por ejemplo tu@correo.com." };
    if (!(await rateLimitHit(`trivia:correo:${await clientIp()}`, 30, HOUR))) return { ok: false, error: "Hiciste muchos intentos seguidos. Espera un rato e intenta de nuevo." };
    const player = await ensurePlayer();
    if (player.email) return { ok: true };
    await attachGuestEmail(-player.key, email);
    return { ok: true };
  } catch (e) {
    console.error("[trivia] dejar correo:", e);
    return { ok: false, error: "No pudimos guardar tu correo. Intenta de nuevo." };
  }
}
