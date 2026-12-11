import { isDbConfigured } from "@/lib/db";
import { ensureWeeklyGame } from "@/lib/trivia";
import { scheduleTriviaReminders } from "@/lib/trivia-reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Tarea programada del día de la trivia (Vercel Cron, ver vercel.json): deja programados en Resend los dos correos de aviso.
 * La tarea diaria (/api/cron/sincronizar) hace lo mismo un rato después, como respaldo. Vercel envía
 * "Authorization: Bearer <CRON_SECRET>"; sin esa variable, o con otra clave, no hace nada.
 */
export async function GET(request: Request) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) return Response.json({ ok: false, error: "CRON_SECRET no está configurada." }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ ok: false, error: "No autorizado." }, { status: 401 });
  if (!isDbConfigured()) return Response.json({ ok: false, error: "Base de datos sin configurar." }, { status: 503 });
  await ensureWeeklyGame();
  const correos = await scheduleTriviaReminders({ budgetMs: 90_000 });
  return Response.json({ ok: !correos.error, correos });
}
