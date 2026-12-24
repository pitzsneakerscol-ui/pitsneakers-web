import { getCurrentUser } from "@/lib/auth";
import { getDb, isDbConfigured } from "@/lib/db";
import { listPaidOrdersOfMonth } from "@/lib/catalog-orders";
import { getPayoutInfos } from "@/lib/seller-payout";
import { todayBogota } from "@/lib/reseller-shared";
import { sellerForProductId } from "@/lib/offer-seller";
import { sellerBreakdown } from "@/lib/payout";
import productsJson from "@/data/products.json";
import assignmentsJson from "@/data/assignments.json";

export const dynamic = "force-dynamic";

/** Las columnas de la hoja de ventas del dueño (una pestaña por mes), en su mismo orden. */
const HEAD = [
  "CORREO", "NOMBRE COMPRADOR", "APELLIDO COMPRADOR", "CELULAR COMPRADOR", "CEDULA COMPRADOR",
  "NOMBRE DE CONSIGNANTE", "APELLIDO CONSIGNANTE", "CELULAR CONSIGNANTE", "CEDULA DE CONSIGNANTE",
  "REFERENCIA", "TALLA", "CIUDAD", "CONSIGNADO", "CONSIGNAR", "4X1000", "IVA 19%", "TOTAL", "PAGO", "DESPACHADO",
  "FECHA", "PEDIDO", "CANAL", "VENDEDOR SEGUN", "CODIGO DEL PAR", "POSIBLES DUEÑOS EN INVENTARIOS",
];

const loose = (v: string) => v.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9@]+/g, "");
const words = (v: string) => v.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
const sizeNum = (v: string) => /\d+(?:[.,]\d)?/.exec(v)?.[0].replace(",", ".") ?? "";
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

  // Pedido sin vendedor en el panel (casi siempre creado a mano): se busca de quién es el par en el catálogo y cuánto le tocaría.
  const guessed = new Map<number, { userId: number; receives: number }>();
  for (const o of orders) {
    if (o.sellerId) continue;
    const s = await sellerForProductId(o.productId).catch(() => null);
    if (s) guessed.set(o.id, { userId: s.userId, receives: sellerBreakdown(Math.max(0, o.amount + o.discount - o.fee - o.shipFee - o.bfMarkup), s.kind).receives });
  }
  // Lo que el buscador del panel no resuelve: pares "en vivo" ya vendidos, pares del catálogo a nombre de una cuenta del equipo y pedidos fuera del catálogo.
  const dbx = await getDb();
  const allUsers = (await dbx.execute("SELECT id, username, email, display_name FROM users ORDER BY id")).rows;
  const allItems = (await dbx.execute("SELECT id, user_id, brand, name, colorway, size FROM items")).rows;
  const how = new Map<number, string>();
  const textSeller = new Map<number, string>();
  const maybe = new Map<number, string>();
  const price = (o: (typeof orders)[number]) => Math.max(0, o.amount + o.discount - o.fee - o.shipFee - o.bfMarkup);
  for (const o of orders) {
    if (o.sellerId || guessed.has(o.id)) continue;
    const live = /^LIVE-(\d+)/.exec(o.productId);
    if (live) {
      const it = allItems.find((i) => Number(i.id) === Number(live[1]));
      if (it) { guessed.set(o.id, { userId: Number(it.user_id), receives: sellerBreakdown(price(o)).receives }); how.set(o.id, "INVENTARIO DEL VENDEDOR"); }
      continue;
    }
    const prod = (productsJson as { id: string; slug: string }[]).find((p) => p.id === o.productId);
    if (prod) {
      const a = (assignmentsJson as { slug: string; seller: string }[]).find((x) => x.slug === prod.slug);
      if (!a?.seller) { how.set(o.id, "CATALOGO: PAR SIN VENDEDOR (DE LA CASA)"); continue; }
      const u = allUsers.find((x) => [x.username, x.email, x.display_name].some((k) => k && loose(String(k)) === loose(a.seller)));
      if (u) { guessed.set(o.id, { userId: Number(u.id), receives: sellerBreakdown(price(o)).receives }); how.set(o.id, "CATALOGO"); }
      else { textSeller.set(o.id, a.seller); how.set(o.id, "CATALOGO (SIN CUENTA EN EL PANEL)"); }
      continue;
    }
    // Fuera del catálogo: pares de inventarios de vendedores con las mismas palabras y la misma talla. Es solo una pista.
    const want = words(o.productName).filter((w) => !words(o.brand).includes(w));
    const size = sizeNum(o.size);
    if (want.length === 0) continue;
    const owners = new Set<number>();
    for (const i of allItems) {
      const hay = words(`${i.brand} ${i.name} ${i.colorway}`);
      if (want.every((w) => hay.includes(w)) && (!size || sizeNum(String(i.size)) === size)) owners.add(Number(i.user_id));
    }
    if (owners.size > 0) maybe.set(o.id, [...owners].map((id) => { const u = allUsers.find((x) => Number(x.id) === id); return String(u?.display_name || u?.username || id); }).join(" / "));
  }
  const sellerIds = [...new Set([...orders.map((o) => o.sellerId), ...[...guessed.values()].map((g) => g.userId)].filter((id): id is number => Boolean(id)))];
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
    const guess = guessed.get(o.id);
    const sid = o.sellerId || guess?.userId || 0;
    const seller = sid ? sellers.get(sid) : undefined;
    const info = sid ? payInfos.get(sid) : undefined;
    const [sName, sLast] = splitName(info?.holder || seller?.name || textSeller.get(o.id) || "");
    const toSeller = o.sellerId ? o.payoutAmount : guess?.receives ?? 0;
    lines.push([
      o.buyerEmail.toUpperCase(), name, last, o.buyerPhone.replace(/\D/g, "").slice(-10), o.shipDocument.replace(/\D/g, ""),
      sName, sLast, (seller?.whatsapp ?? "").replace(/\D/g, "").slice(-10), (info?.document ?? "").replace(/\D/g, ""),
      `${o.brand} ${o.productName}`.toUpperCase(), o.size && o.size !== "Única" ? `${o.size} US` : "X", o.buyerCity.toUpperCase(),
      o.amount, toSeller || "", toSeller ? Math.round(toSeller * 0.004) : 0, 0, o.amount - toSeller,
      o.sellerId && o.payoutStatus === "pagado" ? "SI" : "", ["despachado", "entregado"].includes(o.fulfillment) ? "SI" : "",
      dayBogota(o.paidAt ?? o.createdAt), o.reference, o.paymentMethod,
      o.sellerId ? "PANEL" : how.get(o.id) ?? (guess ? "CATALOGO" : o.productId.startsWith("FUERA") ? "FUERA DEL CATALOGO: NO SE SABE" : "SIN ENCONTRAR"), o.productId, maybe.get(o.id) ?? "",
    ].map(clean).join("\t"));
  }
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
