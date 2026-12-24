import "server-only";
import { getDb } from "@/lib/db";
import { importContacts, normalizePhone, type ImportResult, type ParsedContact } from "@/lib/contacts";
import { isSendableEmail } from "@/lib/campaigns";
import { isEmail } from "@/lib/reseller-shared";

/**
 * Los clientes que compran entran a Contactos, la lista de las campañas y del correo diario (pedido del dueño, 24 dic 2026).
 * Reglas, las mismas de cualquier importación: quien ya está solo se completa (no se pisan sus datos) y a quien se dio de baja
 * no se le quita la baja. Solo cuentan los pedidos pagados.
 */
export const ORDER_SOURCE = "Pedido";

interface Buyer {
  email: string;
  name: string;
  phone: string;
  city: string;
}

function toContact(b: Buyer): ParsedContact | null {
  const email = b.email.trim().toLowerCase();
  if (!isEmail(email) || !isSendableEmail(email)) return null;
  return { email, name: b.name.trim().slice(0, 120), phone: normalizePhone(b.phone), city: b.city.trim().slice(0, 80), notes: "", unsubscribed: false };
}

/** Agrega a Contactos al cliente de un pedido recién pagado. Nunca falla: un problema aquí no puede dañar el pedido. */
export async function addOrderContact(order: { buyerEmail: string; buyerName: string; buyerPhone: string; buyerCity: string }): Promise<void> {
  try {
    const c = toContact({ email: order.buyerEmail, name: order.buyerName, phone: order.buyerPhone, city: order.buyerCity });
    if (c) await importContacts([c], ORDER_SOURCE);
  } catch (e) {
    console.error("[contactos] no se pudo agregar el cliente del pedido", e instanceof Error ? e.message : e);
  }
}

/** Pasa a Contactos los correos de todos los pedidos pagados. Se puede repetir sin problema. */
export async function importOrderContacts(): Promise<ImportResult & { invalid: number; orders: number }> {
  const db = await getDb();
  const r = await db.execute("SELECT buyer_email, buyer_name, buyer_phone, buyer_city FROM catalog_orders WHERE status = 'pagado' AND buyer_email <> '' ORDER BY created_at DESC");
  const byEmail = new Map<string, ParsedContact>();
  let invalid = 0;
  for (const row of r.rows) {
    const c = toContact({ email: String(row.buyer_email), name: String(row.buyer_name ?? ""), phone: String(row.buyer_phone ?? ""), city: String(row.buyer_city ?? "") });
    if (!c) invalid++;
    else if (!byEmail.has(c.email)) byEmail.set(c.email, c); // el pedido más reciente manda
  }
  const res = byEmail.size > 0 ? await importContacts([...byEmail.values()], ORDER_SOURCE) : { added: 0, updated: 0, unsubscribed: 0 };
  return { ...res, invalid, orders: r.rows.length };
}
