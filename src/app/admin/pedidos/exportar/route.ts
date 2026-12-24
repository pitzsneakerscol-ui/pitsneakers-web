import { getCurrentUser } from "@/lib/auth";
import { isDbConfigured } from "@/lib/db";
import { listPaidOrdersOfMonth } from "@/lib/catalog-orders";
import { todayBogota } from "@/lib/reseller-shared";
import { SHEET_HEAD, buildSheetRows } from "@/lib/sales-sheet";

export const dynamic = "force-dynamic";

/** Ventas pagadas de un mes en el formato de la hoja de ventas: texto separado por tabuladores, listo para pegar. `?mes=2026-12` (por defecto, el mes actual). */
export async function GET(request: Request) {
  if (!isDbConfigured()) return new Response("No disponible", { status: 404 });
  const user = await getCurrentUser();
  if (!user?.isAdmin) return new Response("Solo el administrador puede descargar las ventas.", { status: 401 });
  const asked = new URL(request.url).searchParams.get("mes") ?? "";
  const month = /^\d{4}-\d{2}$/.test(asked) ? asked : todayBogota().slice(0, 7);
  const orders = await listPaidOrdersOfMonth(month);

  const rows = await buildSheetRows(orders);
  const lines = [SHEET_HEAD.join("\t"), ...rows.map((r) => r.cells.join("\t"))];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
