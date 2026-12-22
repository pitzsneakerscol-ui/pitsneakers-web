import "server-only";
import { advanceFulfillment, getOrderById, listTrackable, orderPhotoIds, markSkyStatus, setSkyStatus, type CatalogOrder } from "@/lib/catalog-orders";
import { buyerAtBranchEmail, buyerDeliveredEmail, buyerDeliveryAttemptEmail, buyerInTransitEmail, buyerOutForDeliveryEmail, buyerShippedEmail, teamShipmentIssueEmail } from "@/lib/order-emails";
import { sendEmail, isEmailConfigured } from "@/lib/email";
import { hasOrderMail, sendOrderEmail, type OrderMailKind } from "@/lib/order-mail-log";
import { pushOrderStep } from "@/lib/push-events";
import { getGuide, isSkydropxConfigured } from "@/lib/skydropx";
import { siteConfig } from "@/config/site";
import type { Fulfillment } from "@/lib/fulfillment-shared";

/**
 * Pasa el recorrido que reporta la transportadora (vía Skydropx) al seguimiento del pedido:
 *  - recogido / en tránsito / reparto / en sucursal → Despachado (y se le avisa al cliente con su guía)
 *  - entregado → Entregado (y se le pide la reseña)
 *  - excepción / devolución / cancelado / retenido → Incidencia (y se le avisa al equipo)
 * Nunca retrocede un pedido: si el equipo ya lo marcó entregado, queda entregado.
 */
type Target = "despachado" | "entregado" | "incidencia";

const TARGET: Record<string, Target> = {
  picked_up: "despachado",
  in_transit: "despachado",
  last_mile: "despachado",
  delivery_attempt: "despachado",
  delivered_to_branch: "despachado",
  delivered: "entregado",
  exception: "incidencia",
  in_return: "incidencia",
  canceled: "incidencia",
  destroyed: "incidencia",
  retained: "incidencia",
};

/** Texto en español del estado de la transportadora (se muestra en el panel y en el aviso al equipo). */
export const SKY_STATUS_LABEL: Record<string, string> = {
  created: "Guía creada, esperando recogida",
  courier_near: "El mensajero está por llegar",
  picked_up: "Recogido por la transportadora",
  in_transit: "En tránsito",
  last_mile: "En ruta de entrega",
  delivery_attempt: "Intento de entrega fallido",
  delivered_to_branch: "Disponible en sucursal",
  delivered: "Entregado",
  exception: "Novedad en el envío",
  in_return: "En devolución",
  canceled: "Envío cancelado",
  destroyed: "Paquete destruido",
  retained: "Paquete retenido",
};

/** Correo al comprador por cada estado del viaje. `once`: solo una vez por pedido (un intento de entrega sí se puede repetir). */
const TRAVEL_MAIL: Record<string, { kind: OrderMailKind; once: boolean; build: (o: CatalogOrder) => { subject: string; body: string } }> = {
  in_transit: { kind: "transito", once: true, build: buyerInTransitEmail },
  last_mile: { kind: "reparto", once: true, build: buyerOutForDeliveryEmail },
  delivery_attempt: { kind: "intento", once: false, build: buyerDeliveryAttemptEmail },
  delivered_to_branch: { kind: "sucursal", once: true, build: buyerAtBranchEmail },
};

export const skyStatusLabel = (s: string) => SKY_STATUS_LABEL[s] ?? s;

/** Si el cambio es válido desde el paso actual (nunca se retrocede ni se pisa una incidencia manual). */
function allowed(from: Fulfillment, to: Target): boolean {
  if (from === "entregado" || from === "") return false;
  if (to === "despachado") return from === "por_preparar" || from === "hacia_verificacion" || from === "preparando";
  if (to === "entregado") return true;
  return from !== "incidencia";
}

async function mail(to: string, m: { subject: string; body: string }): Promise<void> {
  if (!isEmailConfigured()) return;
  await sendEmail({ to, subject: m.subject, body: m.body }).catch(() => undefined);
}

/** Aviso al comprador: sale y queda anotado en el pedido (se ve en el panel de pedidos). */
async function buyerMail(o: CatalogOrder, kind: OrderMailKind, m: { subject: string; body: string }): Promise<void> {
  if (!isEmailConfigured()) return;
  await sendOrderEmail(o, kind, m);
}

/**
 * Aplica un estado de recorrido a un pedido: lo guarda y, si corresponde, cambia el paso y manda los correos (una sola vez).
 * Devuelve el paso nuevo, o null si no hubo cambio.
 */
export async function applyTracking(order: CatalogOrder, skyStatus: string, tracking = "", labelUrl = ""): Promise<Target | null> {
  const status = skyStatus.trim().toLowerCase();
  const changed = await markSkyStatus(order.id, status);
  await setSkyStatus(order.id, status, tracking, labelUrl);
  const to = TARGET[status];
  const res = to && allowed(order.fulfillment, to) ? await advanceFulfillment(order.id, order.fulfillment, to) : null;
  // res es null si no había cambio de paso o si otro aviso ya lo hizo (así no se repiten los correos del paso).
  let justShipped = false;
  if (res && to === "despachado" && res.firstShip) {
    await buyerMail(res.order, "despachado", buyerShippedEmail(res.order, await orderPhotoIds(res.order.id)));
    await pushOrderStep(res.order, "despachado");
    justShipped = true;
  } else if (res && to === "entregado") {
    await buyerMail(res.order, "entregado", buyerDeliveredEmail(res.order));
    await pushOrderStep(res.order, "entregado");
  } else if (res && to === "incidencia") await mail(siteConfig.contactEmail, teamShipmentIssueEmail(res.order, skyStatusLabel(status)));

  // Avisos del recorrido mientras el paquete viaja: en camino, sale a reparto, intento fallido, en sucursal.
  // Uno por cada cambio de estado, y nunca dos correos del mismo tipo aunque la transportadora repita el estado.
  const travel = TRAVEL_MAIL[status];
  if (changed && travel && order.fulfillment !== "entregado" && order.delivery !== "recogida") {
    // El correo de despachado que acaba de salir ya muestra "En camino": no se manda otro encima.
    const skip = (justShipped && travel.kind === "transito") || (travel.once && (await hasOrderMail(order.id, travel.kind)));
    if (!skip) {
      const fresh = (await getOrderById(order.id)) ?? order;
      if (fresh.fulfillment !== "entregado") await buyerMail(fresh, travel.kind, travel.build(fresh));
    }
  }
  return res ? (to ?? null) : null;
}

/** Consulta a Skydropx el estado de un pedido y lo aplica. Devuelve el paso nuevo, si lo hubo. */
export async function refreshOrder(order: CatalogOrder): Promise<Target | null> {
  if (!isSkydropxConfigured() || !order.skyShipmentId || order.skyShipmentId === "pending") return null;
  const g = await getGuide(order.skyShipmentId);
  return applyTracking(order, g.trackingStatus, g.tracking, g.labelUrl);
}

/** Como refreshOrder, pero solo si el pedido está en camino y lleva más de `staleMs` sin consultarse. Nunca lanza error. */
export async function refreshIfStale(order: CatalogOrder, staleMs = 10 * 60_000): Promise<void> {
  const open = order.status === "pagado" && order.fulfillment !== "entregado" && order.fulfillment !== "";
  if (!open || (order.trackedAt !== null && Date.now() - order.trackedAt < staleMs)) return;
  await refreshOrder(order).catch(() => undefined);
}

/** Respaldo por si un webhook se pierde: revisa los pedidos en camino que llevan más de `staleMs` sin consultarse. */
export async function syncTracking(opts: { staleMs?: number; limit?: number } = {}): Promise<{ revisados: number; cambios: number; errores: number }> {
  if (!isSkydropxConfigured()) return { revisados: 0, cambios: 0, errores: 0 };
  const list = await listTrackable(opts.staleMs ?? 20 * 60_000, opts.limit ?? 25);
  let cambios = 0;
  let errores = 0;
  for (const o of list) {
    try {
      if (await refreshOrder(o)) cambios++;
    } catch {
      errores++;
    }
    await new Promise((r) => setTimeout(r, 600)); // la API admite 2 solicitudes por segundo
  }
  return { revisados: list.length, cambios, errores };
}

let lastSoon = 0;
/**
 * Puesta al día "de pasada": la llaman las visitas a la página para que el rastreo no dependa solo del aviso de Skydropx
 * ni de la tarea diaria. Como mucho una vez cada 10 minutos por servidor, y solo consulta los pedidos que llevan 15 sin revisarse.
 */
export async function syncTrackingSoon(): Promise<void> {
  const now = Date.now();
  if (now - lastSoon < 10 * 60_000 || !isSkydropxConfigured()) return;
  lastSoon = now;
  await syncTracking({ staleMs: 15 * 60_000, limit: 8 }).catch(() => undefined);
}
