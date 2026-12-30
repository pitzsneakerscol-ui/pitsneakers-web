import { getDb, isDbConfigured } from "@/lib/db";
import { listOrdersForSheet, markSheetSent, type CatalogOrder } from "@/lib/catalog-orders";
import { getPayoutInfos } from "@/lib/seller-payout";
import { sellerForProductId } from "@/lib/offer-seller";
import { sellerBreakdown } from "@/lib/payout";
import productsJson from "@/data/products.json";
import assignmentsJson from "@/data/assignments.json";

/** Las columnas de la hoja de ventas del dueño (una pestaña por mes), en su mismo orden. */
export const SHEET_HEAD = [
  "CORREO", "NOMBRE COMPRADOR", "APELLIDO COMPRADOR", "CELULAR COMPRADOR", "CEDULA COMPRADOR",
  "NOMBRE DE CONSIGNANTE", "APELLIDO CONSIGNANTE", "CELULAR CONSIGNANTE", "CEDULA DE CONSIGNANTE",
  "REFERENCIA", "TALLA", "CIUDAD", "CONSIGNADO", "CONSIGNAR", "4X1000", "IVA 19%", "TOTAL", "PAGO", "DESPACHADO",
  "FECHA", "PEDIDO", "CANAL", "VENDEDOR SEGUN", "CODIGO DEL PAR", "POSIBLES DUEÑOS EN INVENTARIOS",
];

/** Cómo va la casa en las columnas del consignante cuando el par es propio. */
const HOUSE = { name: "PITSNEAKERS SAS", last: "PITSNEAKERS SAS", phone: "3183892136", document: "901926970(2)" };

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

const MONTHS = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
/** Nombre de la pestaña del mes en la hoja: "DICIEMBRE 2026" (hora de Bogotá). */
export const sheetTab = (ms: number) => { const d = dayBogota(ms); return `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`; };
const digits = (v: string) => { const d = v.replace(/\D/g, ""); return d && !d.startsWith("0") && d.length <= 15 ? Number(d) : d; };

export type SheetRow = { id: number; ref: string; paidMs: number; cells: (string | number)[] };

/**
 * Las ventas en el formato de la hoja del dueño (una fila por venta, en el orden de SHEET_HEAD). `yesNo` escribe "NO" donde
 * la salida para pegar deja vacío (PAGO y DESPACHADO), que es como el dueño los lleva en la hoja.
 */
export async function buildSheetRows(orders: CatalogOrder[], yesNo = false): Promise<SheetRow[]> {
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


  const rows: SheetRow[] = [];
  for (const o of orders) {
    const [name, last] = splitName(o.buyerName);
    const guess = guessed.get(o.id);
    const sid = o.sellerId || guess?.userId || 0;
    const seller = sid ? sellers.get(sid) : undefined;
    const info = sid ? payInfos.get(sid) : undefined;
    const house = o.ownerKind === "casa";
    const typed = o.ownerKind === "vendedor";
    const [sName, sLast] = house ? [HOUSE.name, HOUSE.last] : splitName(typed ? o.ownerName : info?.holder || seller?.name || textSeller.get(o.id) || "");
    const sPhone = house ? HOUSE.phone : typed ? o.ownerPhone : seller?.whatsapp ?? "";
    const sDoc = house ? HOUSE.document : typed ? o.ownerDocument : info?.document ?? "";
    const toSeller = house ? 0 : typed ? o.ownerPayout : o.sellerId ? o.payoutAmount : guess?.receives ?? 0;
    const paid = (o.sellerId || typed) && o.payoutStatus === "pagado" ? "SI" : yesNo ? "NO" : "";
    const shipped = ["despachado", "entregado"].includes(o.fulfillment) ? "SI" : yesNo ? "NO" : "";
    const paidMs = o.encBalanceAt ?? o.paidAt ?? o.createdAt;
    rows.push({
      id: o.id,
      ref: o.reference,
      paidMs,
      cells: [
        o.buyerEmail.toUpperCase(), name, last, digits(o.buyerPhone.replace(/\D/g, "").slice(-10)), digits(o.shipDocument),
        sName, sLast, digits(sPhone.replace(/\D/g, "").slice(-10)), house ? sDoc : digits(sDoc),
        `${o.brand} ${o.productName}`.toUpperCase(), o.size && o.size !== "Única" ? `${o.size} US` : "X", o.buyerCity.toUpperCase(),
        o.amount, toSeller || "", toSeller ? Math.round(toSeller * 0.004) : 0, 0, o.amount - toSeller - (yesNo && toSeller ? Math.round(toSeller * 0.004) : 0),
        paid, shipped, dayBogota(paidMs), o.reference, o.paymentMethod,
        house ? "CASA" : typed ? "ESCRITO AL CREAR EL PEDIDO" : o.sellerId ? "PANEL" : how.get(o.id) ?? (guess ? "CATALOGO" : o.productId.startsWith("FUERA") ? "FUERA DEL CATALOGO: NO SE SABE" : "SIN ENCONTRAR"),
        o.productId, house || typed ? "" : maybe.get(o.id) ?? "",
      ].map((c) => (typeof c === "number" ? c : clean(c))),
    });
  }
  return rows;
}

// ── Envío automático a la hoja de Google ─────────────────────────────────────────────────────────────────────────────
// La hoja tiene un programa propio (Apps Script, ver docs/hoja-ventas) que recibe las ventas en un enlace privado y las
// escribe en la pestaña del mes. Ese enlace se guarda en el panel; sin él, aquí no se manda nada.

const KEY_URL = "hoja_ventas_url";
const KEY_SINCE = "hoja_ventas_desde";
const KEY_LAST = "hoja_ventas_ultimo";
/** Solo enlaces de un programa de Google Sheets publicado como aplicación web. */
export const SHEET_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/;

async function getSetting(key: string): Promise<string> {
  const db = await getDb();
  const r = await db.execute({ sql: "SELECT value FROM app_settings WHERE key = ?", args: [key] });
  return r.rows[0] ? String(r.rows[0].value) : "";
}
async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.execute({ sql: "INSERT INTO app_settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", args: [key, value, Date.now()] });
}

export type SheetLast = { at: number; sent: number; error: string };
export type SheetStatus = { connected: boolean; since: number; last: SheetLast | null; pending: number };

const monthStart = (ms: number) => Date.parse(`${dayBogota(ms).slice(0, 7)}-01T00:00:00-05:00`);

export async function sheetStatus(): Promise<SheetStatus> {
  const [url, since, last] = await Promise.all([getSetting(KEY_URL), getSetting(KEY_SINCE), getSetting(KEY_LAST)]);
  let parsed: SheetLast | null = null;
  try { parsed = last ? (JSON.parse(last) as SheetLast) : null; } catch { parsed = null; }
  const pending = url ? (await listOrdersForSheet(monthStart(Number(since) || Date.now()), 200)).length : 0;
  return { connected: Boolean(url), since: Number(since) || 0, last: parsed, pending };
}

async function callSheet(url: string, body: unknown): Promise<{ ok: boolean; error: string; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(40_000), cache: "no-store" });
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(text) as Record<string, unknown>; } catch { return { ok: false, error: `La hoja no respondió como se esperaba (código ${res.status}). Revisa que el programa de la hoja esté publicado para "Cualquier persona".`, data }; }
    return data.ok ? { ok: true, error: "", data } : { ok: false, error: String(data.error || "La hoja rechazó el envío."), data };
  } catch (e) {
    return { ok: false, error: `No se pudo llegar a la hoja: ${e instanceof Error ? e.message : "sin respuesta"}`, data: {} };
  }
}

/** Guarda el enlace de la hoja después de probarlo. Las ventas pagadas desde este momento se agregan; las de antes en el mes solo se completan. */
export async function connectSheet(url: string): Promise<{ ok: boolean; error: string; name: string }> {
  if (!SHEET_URL_RE.test(url)) return { ok: false, error: "Ese no es el enlace del programa de la hoja: empieza por https://script.google.com/macros/s/ y termina en /exec.", name: "" };
  const ping = await callSheet(url, { prueba: true });
  if (!ping.ok) return { ok: false, error: ping.error, name: "" };
  await setSetting(KEY_URL, url);
  if (!(await getSetting(KEY_SINCE))) await setSetting(KEY_SINCE, String(Date.now()));
  return { ok: true, error: "", name: String(ping.data.hoja ?? "") };
}

export async function disconnectSheet(): Promise<void> {
  await setSetting(KEY_URL, "");
}

/**
 * Manda a la hoja las ventas que faltan (nuevas o con cambios). No hace nada si la hoja no está conectada o no hay pendientes.
 * La hoja no repite un pedido que ya tiene: lo completa. Las ventas pagadas antes de conectar la hoja nunca se agregan, solo se completan.
 */
export async function syncSalesSheet(): Promise<{ sent: number; error: string }> {
  if (!isDbConfigured()) return { sent: 0, error: "" };
  const url = await getSetting(KEY_URL);
  if (!url) return { sent: 0, error: "" };
  const since = Number(await getSetting(KEY_SINCE)) || Date.now();
  const orders = await listOrdersForSheet(monthStart(since), 40);
  if (orders.length === 0) return { sent: 0, error: "" };
  const started = Date.now();
  const rows = await buildSheetRows(orders, true);
  const res = await callSheet(url, { ventas: rows.map((r) => ({ pestana: sheetTab(r.paidMs), pedido: r.ref, soloCompletar: r.paidMs < since, celdas: r.cells })) });
  const got = new Set(Array.isArray(res.data.recibidas) ? (res.data.recibidas as unknown[]).map(String) : []);
  const done = rows.filter((r) => got.has(r.ref));
  if (res.ok) await markSheetSent(done.map((r) => r.id), started);
  const error = res.ok ? (done.length < rows.length ? "La hoja no confirmó todas las ventas; se reintenta sola." : "") : res.error;
  await setSetting(KEY_LAST, JSON.stringify({ at: started, sent: res.ok ? done.length : 0, error } satisfies SheetLast));
  if (error) console.error("[hoja de ventas]", error);
  return { sent: res.ok ? done.length : 0, error };
}
