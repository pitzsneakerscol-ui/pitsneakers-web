import { isDbConfigured } from "@/lib/db";
import { runStockCheck } from "@/lib/stock-check-send";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Confirmación semanal del inventario (Vercel Cron, ver vercel.json): lunes pregunta y miércoles recuerda, a las 9:30 a. m. de Bogotá.
 * No hace nada mientras esté apagada en Vendedores → Confirmar inventario.
 */
export async function GET(request: Request) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (!secret) return Response.json({ ok: false, error: "CRON_SECRET no está configurada." }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ ok: false, error: "No autorizado." }, { status: 401 });
  if (!isDbConfigured()) return Response.json({ ok: false, error: "Base de datos sin configurar." }, { status: 503 });
  const r = await runStockCheck(Date.now(), 240_000);
  console.log("[disponibilidad]", JSON.stringify(r));
  return Response.json({ ok: true, ...r });
}
