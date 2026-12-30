import "server-only";
import { getDb } from "@/lib/db";
import { sendEmail, type SendResult } from "@/lib/email";
import type { CatalogOrder } from "@/lib/catalog-orders";
import { isToShip } from "@/lib/fulfillment-shared";
import { isVerified } from "@/lib/verification-shared";

/** Avisos por correo que recibe el comprador a lo largo de un pedido. */
export type OrderMailKind = "confirmacion" | "en_camino" | "recibido" | "verificado" | "despachado" | "transito" | "reparto" | "intento" | "sucursal" | "llegando" | "entregado" | "encargo_pedido" | "encargo_usa" | "encargo_aduana" | "encargo_colombia" | "encargo_pagado";

export const ORDER_MAIL_LABEL: Record<OrderMailKind, string> = {
  confirmacion: "Confirmación",
  en_camino: "En camino a verificación",
  recibido: "Par recibido",
  verificado: "Verificado",
  despachado: "Despachado",
  transito: "En camino",
  reparto: "Sale a reparto",
  intento: "Intento de entrega",
  sucursal: "Disponible en sucursal",
  llegando: "El mensajero está por llegar",
  entregado: "Entregado",
  encargo_pedido: "Encargo confirmado",
  encargo_usa: "Fotos en Estados Unidos",
  encargo_aduana: "Enviado a nuestro punto",
  encargo_colombia: "Fotos en Colombia y cobro del restante",
  encargo_pagado: "Restante recibido",
};

/**
 * El aviso que corresponde al paso en que va el pedido hoy: el que se reenvía desde el panel cuando el correo del cliente
 * estaba mal escrito o el aviso no le llegó. Null si el pedido todavía no tiene un aviso que repetir.
 */
export function currentMailKind(o: Pick<CatalogOrder, "status" | "fulfillment" | "verifChecks" | "encStep">): OrderMailKind | null {
  if (o.status !== "pagado") return null;
  if (o.fulfillment === "despachado") return "despachado";
  if (o.fulfillment === "entregado") return "entregado";
  if (o.encStep && isToShip(o.fulfillment)) return `encargo_${o.encStep}`;
  if (isToShip(o.fulfillment) && isVerified(o.verifChecks)) return "verificado";
  if (o.fulfillment === "preparando") return "recibido";
  if (o.fulfillment === "hacia_verificacion") return "en_camino";
  return null;
}

export interface OrderMail {
  kind: string;
  recipient: string;
  ok: boolean;
  error: string;
  createdAt: number;
}

/**
 * Manda un aviso al comprador de un pedido y deja anotado en el pedido qué se mandó, cuándo y si el servicio de correo lo aceptó.
 * Nunca lanza error: si el registro falla, el correo igual sale.
 */
export async function sendOrderEmail(o: Pick<CatalogOrder, "id" | "buyerEmail">, kind: OrderMailKind, mail: { subject: string; body: string }): Promise<SendResult> {
  const sent: SendResult = await sendEmail({ to: o.buyerEmail, subject: mail.subject, body: mail.body }).catch((e) => ({ ok: false as const, error: e instanceof Error ? e.message.slice(0, 200) : "Fallo de red." }));
  try {
    const db = await getDb();
    await db.execute({
      sql: "INSERT INTO order_mails (order_id, kind, recipient, ok, error, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      args: [o.id, kind, o.buyerEmail.slice(0, 120), sent.ok ? 1 : 0, sent.ok ? "" : sent.error.slice(0, 200), Date.now()],
    });
  } catch {
    /* el registro es informativo: no frena el aviso */
  }
  return sent;
}

/** Si a este pedido ya se le mandó (y el servicio lo aceptó) un aviso de este tipo: así un estado que la transportadora repite no repite el correo. */
export async function hasOrderMail(orderId: number, kind: OrderMailKind): Promise<boolean> {
  try {
    const db = await getDb();
    const r = await db.execute({ sql: "SELECT 1 FROM order_mails WHERE order_id = ? AND kind = ? AND ok = 1 LIMIT 1", args: [orderId, kind] });
    return r.rows.length > 0;
  } catch {
    return false;
  }
}

/** Correos mandados por pedido, del más viejo al más nuevo (vacío si la base falla: el panel se muestra igual). */
export async function listOrderMails(orderIds: number[]): Promise<Map<number, OrderMail[]>> {
  const map = new Map<number, OrderMail[]>();
  if (orderIds.length === 0) return map;
  try {
    const db = await getDb();
    const r = await db.execute({ sql: `SELECT order_id, kind, recipient, ok, error, created_at FROM order_mails WHERE order_id IN (${orderIds.map(() => "?").join(",")}) ORDER BY id`, args: orderIds });
    for (const row of r.rows) {
      const k = Number(row.order_id);
      map.set(k, [...(map.get(k) ?? []), { kind: String(row.kind), recipient: String(row.recipient), ok: Number(row.ok) === 1, error: String(row.error), createdAt: Number(row.created_at) }]);
    }
  } catch {
    /* sin registro: se muestra vacío */
  }
  return map;
}
