import "server-only";
import { listResellers } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { getOrderById, type CatalogOrder } from "@/lib/catalog-orders";
import type { SellerOptions } from "@/lib/sale-shared";
import { getPayoutInfos } from "@/lib/seller-payout";
import { payInfoByPhone } from "@/lib/pay-link";
import { payoutDestination } from "@/lib/payout-shared";

/**
 * Quién vendió un pedido. No tiene que ver con quién publicó el par: la mayoría de las ventas las cierra alguien de la
 * comunidad por WhatsApp. Puede ser alguien sin cuenta (sus datos quedan en el pedido), un vendedor con cuenta o la casa.
 */
export type OrderSeller =
  | { kind: "casa" }
  | { kind: "vendedor"; name: string; phone: string; document: string; payout: number }
  | { kind: "cuenta"; userId: number; payout: number };

const clean = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Lee del formulario quién lo vendió. `amount`: precio de la venta, para no consignar de más. */
export async function parseOrderSeller(fd: FormData, amount: number): Promise<OrderSeller | { error: string }> {
  const kind = clean(fd, "seller", 12);
  if (kind === "casa") return { kind };
  if (kind !== "vendedor" && kind !== "cuenta") return { error: "Elige quién vendió el par." };
  const payout = Number(clean(fd, "ownerPayout", 20).replace(/\D/g, ""));
  if (!(payout > 0 && payout <= amount)) return { error: "Escribe cuánto se le consigna al vendedor (en pesos, sin puntos). No puede ser más que el precio de la venta." };
  if (kind === "cuenta") {
    const userId = Number(clean(fd, "ownerUser", 12));
    if (!(await listResellers()).some((r) => r.id === userId)) return { error: "Elige el vendedor de la lista." };
    return { kind, userId, payout };
  }
  const name = clean(fd, "ownerName", 80);
  const phone = clean(fd, "ownerPhone", 20).replace(/\D/g, "").replace(/^57(?=\d{10}$)/, "");
  const document = clean(fd, "ownerDocument", 14).replace(/\D/g, "");
  if (name.length < 3) return { error: "Escribe el nombre del vendedor." };
  if (phone && !/^3\d{9}$/.test(phone)) return { error: "El celular del vendedor debe tener 10 números (empieza por 3) o déjalo vacío." };
  if (document && !/^\d{5,12}$/.test(document)) return { error: "La cédula del vendedor debe tener entre 5 y 12 números, o déjala vacía." };
  return { kind, name, phone, document, payout };
}

/**
 * Guarda quién vendió el pedido. Si cambia la persona, se borra lo que se le había confirmado a la anterior.
 * Con el pago ya empezado no se cambia: primero hay que devolverlo a pendiente. Devuelve el motivo si no se pudo.
 */
export async function assignOrderSeller(id: number, s: OrderSeller): Promise<string> {
  const o = await getOrderById(id);
  if (!o) return "No encontré ese pedido.";
  if (o.payoutStatus !== "pendiente") return `Ya empezaste o hiciste el pago de ${o.reference}: devuélvelo a pendiente antes de cambiar quién lo vendió.`;
  const userId = s.kind === "cuenta" ? s.userId : 0;
  const same = (o.sellerId ?? 0) === userId;
  const typed = s.kind === "vendedor" ? s : { name: "", phone: "", document: "", payout: 0 };
  const db = await getDb();
  await db.execute({
    sql: `UPDATE catalog_orders SET seller_id = ?, payout_amount = ?, owner_kind = ?, owner_name = ?, owner_phone = ?, owner_document = ?, owner_payout = ?,
          seller_confirmed_at = ?, seller_dropped_at = ?, sheet_sent_at = NULL WHERE id = ?`,
    args: [userId, s.kind === "cuenta" ? s.payout : 0, s.kind === "cuenta" ? "" : s.kind, typed.name, typed.phone, typed.document, typed.payout, same ? o.sellerConfirmedAt : null, same ? o.sellerDroppedAt : null, id],
  });
  return "";
}

/** Cuentas de vendedores y gente de la comunidad que ya vendió (sus datos salen de los pedidos anteriores). */
export async function sellerOptions(orders: CatalogOrder[]): Promise<SellerOptions> {
  const resellers = (await listResellers()).filter((r) => !r.suspended);
  const [byUser, byPhone] = await Promise.all([getPayoutInfos(resellers.map((r) => r.id)), payInfoByPhone()]);
  const accounts = resellers
    .map((r) => ({ id: r.id, name: r.displayName && r.displayName.toLowerCase() !== r.username.toLowerCase() ? `${r.displayName} (${r.username})` : r.username, payTo: byUser.has(r.id) ? payoutDestination(byUser.get(r.id)!) : "" }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const known = new Map<string, SellerOptions["known"][number]>();
  for (const o of orders) {
    if (o.ownerKind !== "vendedor" || !o.ownerName) continue;
    const key = o.ownerName.toLowerCase();
    const k = known.get(key) ?? { name: o.ownerName, phone: "", document: "", payTo: "" };
    const phone = k.phone || o.ownerPhone;
    const info = byPhone.get(phone);
    known.set(key, { name: k.name, phone, document: k.document || o.ownerDocument, payTo: info ? payoutDestination(info) : "" });
  }
  return { accounts, known: [...known.values()].sort((a, b) => a.name.localeCompare(b.name, "es")) };
}
