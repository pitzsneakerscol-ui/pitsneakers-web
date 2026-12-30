import "server-only";
import { weeklyTrivia } from "@/config/trivia";
import { getDb } from "@/lib/db";
import { sendPush } from "@/lib/push";
import { formatPrice } from "@/lib/format";
import { createNotification } from "@/lib/notifications";
import { PAYOUT_WINDOW, type PayoutStatus } from "@/lib/payout-shared";
import type { CatalogOrder } from "@/lib/catalog-orders";
import type { BuyerOffer } from "@/lib/buyer-offers";
import type { EncargoStep } from "@/lib/encargo-shared";

/** Avisos push de cada evento de la tienda. Todos son "dispara y olvida": nunca lanzan error ni frenan la acción que los origina. */

export type OrderPushStep = "confirmada" | "en_camino" | "recibido" | "verificado" | "despachado" | "entregado";

const ORDER_TEXT: Record<OrderPushStep, (name: string) => { title: string; body: string }> = {
  confirmada: (n) => ({ title: "Compra confirmada ✅", body: `Recibimos tu pago por ${n}.` }),
  en_camino: (n) => ({ title: "Tu par va a verificación", body: `${n} viene en camino a nuestro punto de verificación.` }),
  recibido: (n) => ({ title: "Recibimos tu par 📦", body: `${n} ya está en nuestro punto de verificación.` }),
  verificado: (n) => ({ title: "Tu par fue verificado ✅", body: `${n} pasó el Pits Enigma Verification Process.` }),
  despachado: (n) => ({ title: "Tu pedido va en camino 🚚", body: `${n} ya salió. Mira la guía en tu pedido.` }),
  entregado: (n) => ({ title: "Tu pedido llegó 🎉", body: `${n} fue entregado. ¡A estrenar!` }),
};

const SELLER_TEXT: Record<OrderPushStep, (n: string, pay: string) => { title: string; body: string }> = {
  confirmada: (n, pay) => ({ title: `¡Vendiste tu ${n}! 🎉`, body: `El cliente ya pagó. Recibes ${pay}, una vez entregado el pedido (${PAYOUT_WINDOW}).` }),
  en_camino: (n) => ({ title: "Tu par va a verificación", body: `${n} va en camino a nuestro punto de verificación.` }),
  recibido: (n) => ({ title: "Recibimos tu par 📦", body: `${n} ya está en nuestro punto de verificación.` }),
  verificado: (n) => ({ title: "Tu par fue verificado ✅", body: `${n} pasó el Pits Enigma Verification Process.` }),
  despachado: (n) => ({ title: "Tu par va en camino al comprador 🚚", body: `${n} ya salió con la transportadora.` }),
  entregado: (n, pay) => ({ title: "Tu par llegó al comprador 🎉", body: `${n} fue entregado. Tu pago de ${pay} llega en ${PAYOUT_WINDOW}.` }),
};

const orderName = (o: CatalogOrder) => `${o.brand} ${o.productName}`.trim().replace(/^(\S+) \1 /, "$1 ");

/** Avisa al revendedor dueño del par (campana, celular y navegador) de en qué paso va su pedido. Nunca lanza error. */
async function notifySellerOfOrderStep(order: CatalogOrder, step: OrderPushStep): Promise<void> {
  try {
    if (!order.sellerId) return;
    const base = SELLER_TEXT[step](orderName(order), formatPrice(order.payoutAmount));
    // Si el comprador recoge en el punto de verificación no hay transportadora.
    const msg = order.delivery === "recogida" && step === "despachado" ? { title: "Tu par está listo para el comprador 📍", body: `${orderName(order)} está listo: el comprador lo recoge en nuestro punto de verificación.` } : base;
    await createNotification(order.sellerId, { kind: "info", ...msg, href: "/revendedores/pedidos" });
  } catch (e) {
    console.error("[push] pedido (vendedor):", e);
  }
}

/** Avisa al revendedor de que cambió el estado del pago de un pedido suyo. Nunca lanza error. */
export async function notifySellerPayout(order: CatalogOrder, status: PayoutStatus): Promise<void> {
  try {
    if (!order.sellerId || status === "pendiente") return;
    const name = orderName(order);
    const pay = formatPrice(order.payoutAmount);
    const msg =
      status === "en_proceso"
        ? { title: "Estamos haciendo tu pago", body: `${name}: ${pay}. Llega a tu cuenta en ${PAYOUT_WINDOW} desde que lo iniciamos.` }
        : { title: "Te pagamos ✅", body: `${name}: te consignamos ${pay}.` };
    await createNotification(order.sellerId, { kind: "info", ...msg, href: "/revendedores/pedidos" });
  } catch (e) {
    console.error("[push] pago (vendedor):", e);
  }
}

/** Avisa al comprador de un pedido, si tiene cuenta y la app instalada (se liga por el correo del pedido); y al revendedor dueño del par. */
export async function pushOrderStep(order: CatalogOrder, step: OrderPushStep): Promise<void> {
  await notifySellerOfOrderStep(order, step);
  try {
    const db = await getDb();
    const r = await db.execute({ sql: "SELECT id FROM buyers WHERE email = ?", args: [order.buyerEmail.trim().toLowerCase()] });
    if (!r.rows[0]) return;
    const name = `${order.brand} ${order.productName}`.trim().replace(/^(\S+) \1 /, "$1 ");
    const pickupText = order.delivery === "recogida" && step === "despachado" ? { title: "Tu pedido está listo para recoger 📍", body: `${name} te espera en nuestro punto de verificación. Coordina el día y la hora por WhatsApp.` } : null;
    await sendPush({ buyerIds: [Number(r.rows[0].id)] }, { ...(pickupText ?? ORDER_TEXT[step](name)), url: `/pedido/${order.reference}` });
  } catch (e) {
    console.error("[push] pedido:", e);
  }
}

const ENCARGO_TEXT: Record<EncargoStep, (n: string) => { title: string; body: string }> = {
  pedido: (n) => ({ title: "Encargo confirmado ✅", body: `Recibimos tu abono por ${n}.` }),
  usa: (n) => ({ title: "Tu par llegó a Estados Unidos 📸", body: `Ya puedes ver las fotos de ${n}.` }),
  aduana: (n) => ({ title: "Tu par fue enviado a nuestro punto ✈️", body: `${n} viene hacia Colombia y está en proceso de aduana.` }),
  colombia: (n) => ({ title: "Tu par ya está en Colombia 🇨🇴", body: `Mira las fotos de ${n} en tu encargo.` }),
  pagado: (n) => ({ title: "Encargo pagado ✅", body: `Ya estamos alistando ${n} para la entrega.` }),
};

/** Avisa al comprador en qué paso va su encargo, si tiene cuenta y la app instalada. Nunca lanza error. */
export async function pushEncargoStep(order: CatalogOrder, step: EncargoStep): Promise<void> {
  try {
    if (!order.buyerEmail) return;
    const db = await getDb();
    const r = await db.execute({ sql: "SELECT id FROM buyers WHERE email = ?", args: [order.buyerEmail.trim().toLowerCase()] });
    if (r.rows[0]) await sendPush({ buyerIds: [Number(r.rows[0].id)] }, { ...ENCARGO_TEXT[step](orderName(order)), url: `/pedido/${order.reference}` });
  } catch (e) {
    console.error("[push] encargo:", e);
  }
}

/** Avisa al comprador de que el dueño respondió su oferta. */
export async function pushOfferAnswer(o: BuyerOffer, kind: "aceptada" | "rechazada" | "contraoferta"): Promise<void> {
  const name = o.productName;
  const msg =
    kind === "aceptada"
      ? { title: "¡Aceptaron tu oferta! 🔥", body: `${name}: tienes ${o.payHours} h para pagarla.` }
      : kind === "contraoferta"
        ? { title: "Te respondieron con una contraoferta", body: `${name}: ${formatPrice(o.counterAmount)}. Míralo en tus ofertas.` }
        : { title: "Respondieron tu oferta", body: `${name}: esta vez no pudo ser. Mira el detalle en tus ofertas.` };
  await sendPush({ buyerIds: [o.buyerId] }, { ...msg, url: "/cuenta/ofertas" }).catch(() => undefined);
}

/** Avisa a quien iba ganando un par de la subasta que lo superaron. */
export async function pushOutbid(waitlistId: number, item: string, amount: number): Promise<void> {
  await sendPush({ waitlistIds: [waitlistId] }, { title: "¡Te superaron! ⚡", body: `${item} va en ${formatPrice(amount)}. Puja de nuevo antes de que cierre.`, url: "/subasta" }).catch(() => undefined);
}

/**
 * Recordatorio de la trivia: una sola vez por juego, el mismo día en que empieza (la tarea diaria lo llama por la mañana).
 * Devuelve cuántos avisos salieron.
 */
export async function pushTriviaReminder(now = Date.now()): Promise<number> {
  try {
    const db = await getDb();
    const r = await db.execute({
      sql: "SELECT id, title, starts_at, auto FROM trivia_games WHERE published = 1 AND push_sent = 0 AND starts_at > ? AND starts_at <= ? ORDER BY starts_at LIMIT 1",
      args: [now, now + 20 * 60 * 60 * 1000],
    });
    const g = r.rows[0];
    if (!g) return 0;
    // Se marca antes de enviar: si la tarea corre dos veces seguidas, el aviso no sale doble.
    const claim = await db.execute({ sql: "UPDATE trivia_games SET push_sent = 1 WHERE id = ? AND push_sent = 0", args: [Number(g.id)] });
    if (claim.rowsAffected === 0) return 0;
    // En la trivia semanal se anuncia la hora en que abre la sala, unos minutos antes de la primera pregunta.
    const at = new Date(Number(g.starts_at) - (Number(g.auto) === 1 ? weeklyTrivia.warmup * 60_000 : 0)).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" });
    const res = await sendPush({ all: true }, { title: "Hoy es la trivia 🧠", body: `Empieza a las ${at}. Responde bien y gana crédito para tu próxima compra.`, url: "/trivia" });
    return res.sent;
  } catch (e) {
    console.error("[push] trivia:", e);
    return 0;
  }
}
