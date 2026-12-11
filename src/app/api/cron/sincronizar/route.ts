import { isDbConfigured } from "@/lib/db";
import { runSync } from "@/lib/seller-sync";
import { notifyInventory } from "@/lib/seller-notify";
import { ensureWeeklyGame } from "@/lib/trivia";
import { syncTracking } from "@/lib/tracking-sync";
import { pushTriviaReminder } from "@/lib/push-events";
import { scheduleTriviaReminders } from "@/lib/trivia-reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Tarea programada (Vercel Cron, ver vercel.json): carga en cada cuenta de vendedor los pares del catálogo que llevan su
 * usuario en la columna VENDEDOR y les avisa por correo. Vercel envía "Authorization: Bearer <CRON_SECRET>"; sin esa
 * variable configurada, o con otra clave, no hace nada.
 */
export async function GET(request: Request) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) return Response.json({ ok: false, error: "CRON_SECRET no está configurada." }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "No autorizado." }, { status: 401 });
  }
  if (!isDbConfigured()) return Response.json({ ok: false, error: "Base de datos sin configurar." }, { status: 503 });

  await ensureWeeklyGame();
  // Correos de la trivia de hoy (10:30 y 11:00): quedan programados en Resend. La tarea /api/cron/trivia lo hace antes; esta es el respaldo.
  const triviaMails = await scheduleTriviaReminders({ budgetMs: 30_000 }).catch(() => null);
  const { added, sellers, waiting, notices } = await runSync();
  let sent = 0;
  let noEmail = 0;
  let failed = 0;
  for (const n of notices) {
    const r = await notifyInventory(n.userId, n.items);
    if (r === "sent") sent++;
    else if (r === "no-email") noEmail++;
    else if (r === "fail") failed++;
  }
  // Respaldo del rastreo: si un aviso de Skydropx se perdió, aquí se ponen al día los pedidos en camino.
  const rastreo = await syncTracking({ staleMs: 60 * 60_000, limit: 40 }).catch(() => null);
  // Aviso en la app de que la trivia es hoy (una sola vez por juego).
  const triviaPush = await pushTriviaReminder();
  return Response.json({ ok: true, avisosTrivia: triviaPush, correosTrivia: triviaMails, pares: added, vendedores: sellers, esperandoCuenta: waiting.length, correos: { enviados: sent, sinCorreo: noEmail, fallidos: failed }, rastreo });
}
