import { getCurrentUser } from "@/lib/auth";
import { getDb, isDbConfigured } from "@/lib/db";
import { listPaidOrdersOfMonth } from "@/lib/catalog-orders";
import { getPayoutInfos } from "@/lib/seller-payout";
import { todayBogota } from "@/lib/reseller-shared";

export const dynamic = "force-dynamic";

/** Las columnas de la hoja de ventas del dueño (una pestaña por mes), en su mismo orden. */
const HEAD = [
  "CORREO", "NOMBRE COMPRADOR", "APELLIDO COMPRADOR", "CELULAR COMPRADOR", "CEDULA COMPRADOR",
  "NOMBRE DE CONSIGNANTE", "APELLIDO CONSIGNANTE", "CELULAR CONSIGNANTE", "CEDULA DE CONSIGNANTE",
  "REFERENCIA", "TALLA", "CIUDAD", "CONSIGNADO", "CONSIGNAR", "4X1000", "IVA 19%", "TOTAL", "PAGO", "DESPACHADO",
  "FECHA", "PEDIDO", "CANAL",
];

const clean = (v: string | number) => String(v).replace(/[\t\r\n]+/g, " ").trim();

/** "juan sebastian arango" → ["JUAN", "SEBASTIAN ARANGO"]; con 4 palabras o más, las dos primeras son el nombre. */
const splitName = (full: string): [string, string] => {
  const w = full.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (w.length <= 1) return [w[0] ?? "", ""];
  const n = w.length >= 4 ? 2 : 1;
  return [w.slice(0, n).join(" "), w.slice(n).join(" ")];
};

const dayBogota = (ms: number) => new Date(ms - 5 * 3600_000).toISOString().slice(0, 10);

/** Ventas pagadas de un mes en el formato de la hoja de ventas: texto separado por tabuladores, listo para pegar. `?mes=2026-12` (por defecto, el mes actual). */
export async function GET(request: Request) {
  if (!isDbConfigured()) return new Response("No disponible", { status: 404 });
  const user = await getCurrentUser();
  if (!user?.isAdmin) return new Response("Solo el administrador puede descargar las ventas.", { status: 401 });
  const asked = new URL(request.url).searchParams.get("mes") ?? "";
  const month = /^\d{4}-\d{2}$/.test(asked) ? asked : todayBogota().slice(0, 7);
  const orders = await listPaidOrdersOfMonth(month);

  const sellerIds = [...new Set(orders.map((o) => o.sellerId).filter((id): id is number => Boolean(id)))];
  const sellers = new Map<number, { name: string; whatsapp: string }>();
  if (sellerIds.length > 0) {
    const db = await getDb();
    const r = await db.execute({ sql: `SELECT id, username, display_name, whatsapp FROM users WHERE id IN (${sellerIds.map(() => "?").join(",")})`, args: sellerIds });
    for (const row of r.rows) sellers.set(Number(row.id), { name: String(row.display_name || row.username), whatsapp: String(row.whatsapp ?? "") });
  }
  const payInfos = await getPayoutInfos(sellerIds);

  const lines = [HEAD.join("\t")];
  for (const o of orders) {
    const [name, last] = splitName(o.buyerName);
    const seller = o.sellerId ? sellers.get(o.sellerId) : undefined;
    const info = o.sellerId ? payInfos.get(o.sellerId) : undefined;
    const [sName, sLast] = splitName(info?.holder || seller?.name || "");
    const toSeller = o.sellerId ? o.payoutAmount : 0;
    lines.push([
      o.buyerEmail.toUpperCase(), name, last, o.buyerPhone.replace(/\D/g, "").slice(-10), o.shipDocument.replace(/\D/g, ""),
      sName, sLast, (seller?.whatsapp ?? "").replace(/\D/g, "").slice(-10), (info?.document ?? "").replace(/\D/g, ""),
      `${o.brand} ${o.productName}`.toUpperCase(), o.size && o.size !== "Única" ? `${o.size} US` : "X", o.buyerCity.toUpperCase(),
      o.amount, toSeller || "", toSeller ? Math.round(toSeller * 0.004) : 0, 0, o.amount - toSeller,
      o.sellerId && o.payoutStatus === "pagado" ? "SI" : "", ["despachado", "entregado"].includes(o.fulfillment) ? "SI" : "",
      dayBogota(o.paidAt ?? o.createdAt), o.reference, o.paymentMethod,
    ].map(clean).join("\t"));
  }
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
