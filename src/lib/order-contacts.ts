import "server-only";
import { getDb } from "@/lib/db";
import { importContacts, normalizePhone, type ImportResult, type ParsedContact } from "@/lib/contacts";
import { isSendableEmail } from "@/lib/campaigns";
import { isEmail } from "@/lib/reseller-shared";
import { listRecipients } from "@/lib/skydropx";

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

export const SHIPPING_SOURCE = "Envío Skydropx";
/** Skydropx acepta hasta 2 consultas por segundo. */
const PAGE_GAP_MS = 550;
/** Un mismo correo con tantos nombres distintos no es de un cliente: es uno de relleno puesto al hacer la guía. */
const FILLER_NAMES = 3;
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z]+/g, " ").trim();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ShippingImport extends ImportResult {
  shipments: number;
  people: number;
  noEmail: number;
  /** correos que no son de clientes: los de la tienda (remitente) y los de relleno */
  excluded: string[];
  /** página desde la que falta seguir, 0 si se leyó todo */
  next: number;
}

/**
 * Pasa a Contactos a los clientes de los envíos hechos con Skydropx (pedido del dueño, 30 dic 2026). Mismas reglas de siempre:
 * no pisa datos y respeta las bajas. Si el historial es muy largo para una sola vez, devuelve desde qué página seguir.
 */
export async function importShippingContacts(from = 1, budgetMs = 240_000): Promise<ShippingImport> {
  const start = Date.now();
  const people = new Map<string, { contact: ParsedContact; names: Set<string> }>();
  const senders = new Set<string>();
  let shipments = 0;
  let noEmail = 0;
  let page = Math.max(1, from);
  let fails = 0;
  while (page > 0 && Date.now() - start < budgetMs) {
    let r: Awaited<ReturnType<typeof listRecipients>>;
    try {
      r = await listRecipients(page);
      fails = 0;
    } catch (e) {
      if (++fails >= 4) throw e;
      await wait(4000 * fails);
      continue;
    }
    shipments += r.shipments;
    for (const s of r.senders) senders.add(s);
    for (const b of r.recipients) {
      const c = toContact(b);
      if (!c) {
        noEmail++;
        continue;
      }
      const hit = people.get(c.email) ?? { contact: c, names: new Set<string>() };
      if (plain(c.name)) hit.names.add(plain(c.name));
      people.set(c.email, hit); // el envío más reciente manda
    }
    page = r.next > page ? r.next : 0;
    if (page) await wait(PAGE_GAP_MS);
  }
  const excluded = [...people].filter(([email, p]) => senders.has(email) || p.names.size >= FILLER_NAMES).map(([email]) => email);
  for (const e of excluded) people.delete(e);
  const list = [...people.values()].map((p) => p.contact);
  const res = list.length > 0 ? await importContacts(list, SHIPPING_SOURCE) : { added: 0, updated: 0, unsubscribed: 0 };
  return { ...res, shipments, people: list.length, noEmail, excluded, next: page };
}
