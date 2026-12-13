import { isDbConfigured } from "@/lib/db";
import { getState } from "@/lib/trivia";
import { getPlayer } from "@/lib/trivia-player";

export const dynamic = "force-dynamic";

/** Estado de la trivia para quien la tiene abierta (con pase, invitado o aún sin jugar). El cliente lo pide solo en los cambios de fase (no en bucle). */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  if (!isDbConfigured()) return Response.json({ error: "no-disponible" }, { status: 503, headers });
  return Response.json(await getState(await getPlayer()), { headers });
}
