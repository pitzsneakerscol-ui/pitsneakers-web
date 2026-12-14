import { isDbConfigured } from "@/lib/db";
import { runDailyNews } from "@/lib/daily-news";
import { extraSlot } from "@/lib/daily-news-content";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Tarea programada del correo diario de novedades (Vercel Cron, ver vercel.json): /api/cron/novedades/am y /pm.
 * Corre un rato antes de la hora y deja los correos PROGRAMADOS en Resend, que los entrega en punto (10:00 a. m. y 7:00 p. m. de Bogotá).
 * Vercel envía "Authorization: Bearer <CRON_SECRET>"; sin esa variable, o con otra clave, no hace nada.
 */
export async function GET(request: Request, { params }: { params: Promise<{ turno: string }> }) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) return Response.json({ ok: false, error: "CRON_SECRET no está configurada." }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ ok: false, error: "No autorizado." }, { status: 401 });
  if (!isDbConfigured()) return Response.json({ ok: false, error: "Base de datos sin configurar." }, { status: 503 });
  const { turno } = await params;
  // "extra": el turno que hoy tiene una hora distinta (ver newsOverrides); un día sin cambios no hace nada.
  const slot = turno === "extra" ? extraSlot(Date.now()) : turno;
  if (slot === null) return Response.json({ ok: true, correo: null, nota: "Hoy no hay correo fuera de horario." });
  if (slot !== "am" && slot !== "pm") return Response.json({ ok: false, error: "Turno desconocido." }, { status: 404 });
  const correo = await runDailyNews(slot, { budgetMs: 240_000 });
  // Queda en los registros de Vercel: campaña, asunto y cuántos correos salieron o fallaron (sin datos de nadie).
  console.log("[novedades]", JSON.stringify(correo));
  return Response.json({ ok: !correo.error, correo });
}
