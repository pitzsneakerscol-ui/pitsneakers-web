import { after } from "next/server";
import { applyTransaction, getOrderByRef, markEmailed, payEncargoBalance } from "@/lib/catalog-orders";
import { encargoBalance, orderOfBalanceRef } from "@/lib/encargo-shared";
import { processingFee } from "@/lib/fees";
import { syncSalesSheet } from "@/lib/sales-sheet";
import { addOrderContact } from "@/lib/order-contacts";
import { isDbConfigured } from "@/lib/db";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { sendOrderEmail } from "@/lib/order-mail-log";
import { pushEncargoStep, pushOrderStep } from "@/lib/push-events";
import { buyerEncargoEmail, buyerPaidEmail, teamEncargoBalanceEmail, teamPaidEmail } from "@/lib/order-emails";
import { siteConfig } from "@/config/site";
import { isWompiTest, verifyEvent, type WompiEvent, type WompiTransaction } from "@/lib/wompi";
import { sendMetaEvent } from "@/lib/meta";
import { feedItemId } from "@/lib/meta-client";

export const dynamic = "force-dynamic";

/** Wompi avisa aquí cada vez que cambia el estado de un pago (configúralo en el panel de Wompi → Desarrolladores → Eventos). */
export async function POST(request: Request) {
  if (!isDbConfigured()) return new Response("no-disponible", { status: 503 });
  let event: WompiEvent;
  try {
    event = (await request.json()) as WompiEvent;
  } catch {
    return new Response("json-invalido", { status: 400 });
  }
  if (!verifyEvent(event, request.headers.get("x-event-checksum"))) return new Response("firma-invalida", { status: 401 });

  const tx = event.data?.transaction;
  if (event.event !== "transaction.updated" || !tx?.reference) return new Response("ok", { status: 200 });

  // Pago en línea del restante de un encargo: lleva la referencia del pedido más un sufijo.
  const encargoRef = orderOfBalanceRef(tx.reference);
  if (encargoRef) return balancePaid(encargoRef, tx);

  const res = await applyTransaction({ reference: tx.reference, id: tx.id, status: tx.status, amountCents: Number(tx.amount_in_cents), method: tx.payment_method_type });
  if (!res) return new Response("pedido-desconocido", { status: 200 });

  if (res.justPaid && isEmailConfigured() && (await markEmailed(res.order.id))) {
    const buyer = buyerPaidEmail(res.order);
    const team = teamPaidEmail(res.order, isWompiTest());
    await Promise.allSettled([
      sendOrderEmail(res.order, "confirmacion", buyer),
      sendEmail({ to: siteConfig.contactEmail, subject: team.subject, body: team.body, replyTo: res.order.buyerEmail }),
    ]);
  }
  if (res.justPaid) await pushOrderStep(res.order, "confirmada");
  // La venta pasa sola a la hoja de ventas del dueño (si está conectada). Si falla, se reintenta al abrir la lista de pedidos.
  if (res.justPaid) after(() => syncSalesSheet().catch(() => undefined));
  // El cliente entra a Contactos (la lista de los correos a la comunidad). Los pagos de prueba no.
  if (res.justPaid && !isWompiTest()) after(() => addOrderContact(res.order));
  // Meta: la compra se avisa desde el servidor (no depende de que el cliente vuelva al sitio). El píxel de /pago/resultado usa el mismo
  // id de evento, así Meta la cuenta una sola vez. Los pagos de prueba no se cuentan.
  if (res.justPaid && !isWompiTest()) {
    const o = res.order;
    await sendMetaEvent({
      name: "Purchase",
      id: `purchase-${o.reference}`,
      url: `${siteConfig.siteUrl}/pago/resultado?ref=${o.reference}`,
      user: { email: o.buyerEmail, phone: o.buyerPhone, name: o.buyerName, city: o.buyerCity },
      custom: { currency: "COP", value: o.amount, order_id: o.reference, content_type: "product", content_ids: [feedItemId(o.productId, o.size)], num_items: 1 },
    });
  }
  return new Response("ok", { status: 200 });
}

/**
 * El cliente pagó en línea el restante de su encargo. Solo se registra si el monto es exactamente el que falta (más el costo de
 * pago en línea) y el encargo lo está esperando; si no, el equipo recibe un correo para revisarlo. Un aviso repetido no hace nada.
 */
async function balancePaid(reference: string, tx: WompiTransaction): Promise<Response> {
  const ok = new Response("ok", { status: 200 });
  if (tx.status !== "APPROVED") return ok;
  const order = await getOrderByRef(reference);
  if (!order) return new Response("pedido-desconocido", { status: 200 });
  const method = `Wompi ${tx.payment_method_type ?? ""} ${tx.id}`.replace(/\s+/g, " ").trim().slice(0, 60);
  if (order.encBalanceMethod === method) return ok;

  const paidCop = Math.round(Number(tx.amount_in_cents) / 100);
  const balance = encargoBalance(order);
  const fee = processingFee(balance);
  const paid = balance > 0 && Number(tx.amount_in_cents) === (balance + fee) * 100 ? await payEncargoBalance(order.id, method, fee) : null;
  // Dos avisos del mismo pago a la vez: el otro ya lo registró.
  if (!paid && (await getOrderByRef(reference))?.encBalanceMethod === method) return ok;
  const test = isWompiTest();
  const problem = paid ? "" : `Entró un pago en línea con la referencia de este encargo, pero ${order.encBalanceAt ? "el restante ya estaba registrado: puede ser un pago doble" : "no coincide con lo que falta por pagar o el encargo ya no estaba en ese paso"}. Revísalo en Wompi (transacción ${tx.id}).`;
  const team = teamEncargoBalanceEmail(paid ?? order, paidCop, test, problem);
  if (isEmailConfigured()) {
    await Promise.allSettled([
      sendEmail({ to: siteConfig.contactEmail, subject: team.subject, body: team.body }),
      ...(paid?.buyerEmail ? [sendOrderEmail(paid, "encargo_pagado", buyerEncargoEmail(paid, "pagado"))] : []),
    ]);
  }
  if (paid) {
    after(() => pushEncargoStep(paid, "pagado"));
    after(() => syncSalesSheet().catch(() => undefined));
  }
  return ok;
}
