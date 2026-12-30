import "server-only";
import { getDb } from "@/lib/db";
import { getOrderById, getOrderByShipment, listOrders, saveGuide, type CatalogOrder } from "@/lib/catalog-orders";
import { sameBuyer } from "@/lib/sale-shared";
import { applyTracking } from "@/lib/tracking-sync";
import { CARRIER_LABEL, getGuide, listShipments, type ShipmentRow } from "@/lib/skydropx";

/**
 * Guías compradas directamente en Skydropx (no con el botón del panel): el pedido no sabe cuál es la suya y por eso no se
 * actualiza solo. Aquí se busca a qué pedido corresponde cada una; enlazarla lo pone al día y le avisa al cliente.
 */
const DAY = 86_400_000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const key = (s: string) => s.replace(/\s+/g, "").toUpperCase();

/** El pedido espera una guía: no está entregado y no tiene una de Skydropx viva. */
const needsGuide = (o: CatalogOrder) =>
  o.status === "pagado" && o.fulfillment !== "entregado" && o.delivery !== "recogida" && (!o.skyShipmentId || (o.skyShipmentId !== "pending" && o.skyStatus === "canceled"));

const mail = (s: string) => s.trim().toLowerCase();

/** Correos que se repiten en envíos de tres personas o más: son de relleno (o de la tienda) y no identifican a nadie. */
function fillerEmails(rows: ShipmentRow[]): Set<string> {
  const names = new Map<string, Set<string>>();
  for (const s of rows) names.set(mail(s.email), (names.get(mail(s.email)) ?? new Set()).add(s.name.trim().toLowerCase()));
  return new Set([...names].filter(([e, n]) => !e || n.size >= 3).map(([e]) => e));
}

export interface SkyMatch {
  order: CatalogOrder;
  guides: ShipmentRow[];
  /** pedidos pagados del mismo cliente, contando este */
  buyerOrders: number;
  /** "clara": un pedido y una guía. "repetida": el cliente tiene varios pedidos o varias guías y la elige el dueño. */
  kind: "clara" | "repetida" | "sin_guia";
}

/** Lee el historial reciente de Skydropx (hasta `maxPages` páginas de diez) y lo cruza con los pedidos sin entregar. */
export async function matchShipments(maxPages = 15): Promise<{ matches: SkyMatch[]; shipments: number; complete: boolean }> {
  const orders = (await listOrders()).filter((o) => o.status === "pagado");
  const pending = orders.filter(needsGuide);
  const used = new Set(orders.map((o) => o.skyShipmentId).filter(Boolean));
  const rows: ShipmentRow[] = [];
  let page = 1;
  let fails = 0;
  for (let n = 0; page > 0 && n < maxPages; ) {
    try {
      const r = await listShipments(page);
      rows.push(...r.rows);
      page = r.next > page ? r.next : 0;
      n++;
    } catch (e) {
      if (++fails > 3) throw e;
      await wait(2000);
    }
    if (page) await wait(550); // Skydropx acepta 2 consultas por segundo
  }
  const free = rows.filter((s) => !s.canceled && !used.has(s.shipmentId));
  const filler = fillerEmails(rows);
  const samePerson = (o: CatalogOrder, s: ShipmentRow) =>
    sameBuyer(o, { buyerName: s.name, buyerPhone: s.phone }) || (Boolean(o.buyerEmail) && !filler.has(mail(s.email)) && mail(s.email) === mail(o.buyerEmail));
  const matches = pending.map((order): SkyMatch => {
    const exact = order.tracking ? free.filter((s) => s.tracking && key(s.tracking) === key(order.tracking)) : [];
    // Una guía anterior al pedido es de otra compra; se deja una semana porque algunas ventas se registran después.
    const guides = exact.length > 0 ? exact : free.filter((s) => samePerson(order, s) && !orders.some((x) => x.id !== order.id && x.tracking && key(x.tracking) === key(s.tracking)) && (!s.createdAt || s.createdAt > order.createdAt - 7 * DAY));
    const buyerOrders = orders.filter((o) => o.id === order.id || sameBuyer(o, order) || (order.buyerEmail && mail(o.buyerEmail) === mail(order.buyerEmail))).length;
    return { order, guides, buyerOrders, kind: guides.length === 0 ? "sin_guia" : guides.length > 1 || buyerOrders > 1 ? "repetida" : "clara" };
  });
  return { matches, shipments: rows.length, complete: page === 0 };
}

/** Une una guía a su pedido, trae su estado y manda al cliente el correo del paso. Devuelve el motivo si no se pudo. */
export async function linkShipment(orderId: number, shipmentId: string): Promise<{ error: string } | { order: CatalogOrder; changed: string | null }> {
  const o = await getOrderById(orderId);
  if (!o || !needsGuide(o)) return { error: "Ese pedido ya tiene su guía o ya se entregó." };
  const g = await getGuide(shipmentId);
  if (!g.shipmentId || !g.tracking) return { error: "Esa guía todavía no tiene número en Skydropx." };
  if (g.trackingStatus === "canceled") return { error: "Esa guía está cancelada en Skydropx." };
  const taken = await getOrderByShipment(g.shipmentId, g.tracking);
  if (taken && taken.id !== o.id) return { error: `Esa guía ya es del pedido ${taken.reference}.` };
  await saveGuide(o.id, { shipmentId: g.shipmentId, carrier: o.carrier && o.tracking === g.tracking ? o.carrier : CARRIER_LABEL, tracking: g.tracking, labelUrl: g.labelUrl, cost: g.cost, postal: o.shipPostal });
  // La guía anterior se canceló y por eso quedó con problema: con la nueva, el pedido vuelve a su curso.
  const db = await getDb();
  const back = o.fulfillment === "incidencia" && o.skyStatus === "canceled" ? "preparando" : o.fulfillment;
  await db.execute({ sql: "UPDATE catalog_orders SET sky_status = '', fulfillment = ? WHERE id = ?", args: [back, o.id] });
  const fresh = (await getOrderById(o.id))!;
  const changed = await applyTracking(fresh, g.trackingStatus, g.tracking, g.labelUrl);
  return { order: (await getOrderById(o.id))!, changed };
}
