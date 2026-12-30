import "server-only";
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { siteConfig } from "@/config/site";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { formatPrice } from "@/lib/format";
import { getOrderById, type CatalogOrder } from "@/lib/catalog-orders";
import { getPayoutInfo, savePayoutInfo } from "@/lib/seller-payout";
import { PAYOUT_WINDOW, isPayoutMethod, type PayoutInfo } from "@/lib/payout-shared";
import { isEmail } from "@/lib/reseller-shared";

/**
 * Enlace con el que quien vendió un par deja dónde consignarle, sin tener que iniciar sesión. Sirve para alguien de la
 * comunidad (sus datos quedan en este enlace) y para un vendedor con cuenta (quedan en su cuenta).
 * El enlace es una clave al azar por pedido; si cambia quién vendió, se anula y sale uno nuevo.
 */
export interface PayLink {
  orderId: number;
  token: string;
  email: string;
  info: PayoutInfo | null;
}

let ready: Promise<unknown> | null = null;
async function db() {
  const d = await getDb();
  ready ??= d.execute(`CREATE TABLE IF NOT EXISTS seller_pay_links (
    order_id INTEGER PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    seller_key TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    method TEXT NOT NULL DEFAULT '',
    bank TEXT NOT NULL DEFAULT '',
    account_type TEXT NOT NULL DEFAULT '',
    account_number TEXT NOT NULL DEFAULT '',
    holder TEXT NOT NULL DEFAULT '',
    document TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL DEFAULT 0
  )`);
  await ready;
  return d;
}

/** A quién hay que pagarle en este pedido; "" si a nadie. */
const sellerKey = (o: CatalogOrder): string => (o.sellerId ? `u:${o.sellerId}` : o.ownerKind === "vendedor" ? `v:${o.ownerPhone || o.ownerName.toLowerCase()}` : "");

export const payAmount = (o: CatalogOrder): number => (o.sellerId ? o.payoutAmount : o.ownerPayout);

export const payLinkUrl = (token: string): string => `${siteConfig.siteUrl.replace(/\/$/, "")}/cobro/${token}`;

const toLink = (r: Record<string, unknown>): PayLink => {
  const method = String(r.method);
  return {
    orderId: Number(r.order_id),
    token: String(r.token),
    email: String(r.email ?? ""),
    info: isPayoutMethod(method)
      ? { method, bank: String(r.bank), accountType: String(r.account_type), accountNumber: String(r.account_number), holder: String(r.holder), document: String(r.document), updatedAt: Number(r.updated_at) }
      : null,
  };
};

/** El enlace del pedido, creándolo si hace falta. null si en ese pedido no hay a quién pagarle. */
export async function ensurePayLink(o: CatalogOrder): Promise<PayLink | null> {
  const key = sellerKey(o);
  if (!key) return null;
  const d = await db();
  await d.execute({ sql: "DELETE FROM seller_pay_links WHERE order_id = ? AND seller_key <> ?", args: [o.id, key] });
  await d.execute({ sql: "INSERT OR IGNORE INTO seller_pay_links (order_id, token, seller_key, created_at) VALUES (?, ?, ?, ?)", args: [o.id, randomBytes(18).toString("base64url"), key, Date.now()] });
  const r = await d.execute({ sql: "SELECT * FROM seller_pay_links WHERE order_id = ?", args: [o.id] });
  return r.rows[0] ? toLink(r.rows[0]) : null;
}

/** Dónde consignarle: los datos de su cuenta o los que dejó por un enlace (en este pedido o en uno anterior con el mismo celular). */
export async function payTarget(o: CatalogOrder, link: PayLink | null): Promise<PayoutInfo | null> {
  if (o.sellerId) return getPayoutInfo(o.sellerId);
  if (link?.info) return link.info;
  return o.ownerPhone ? ((await payInfoByPhone()).get(o.ownerPhone) ?? null) : null;
}

/** Los datos más recientes que dejó cada vendedor de la comunidad, por celular. */
export async function payInfoByPhone(): Promise<Map<string, PayoutInfo>> {
  const d = await db();
  const r = await d.execute("SELECT * FROM seller_pay_links WHERE seller_key LIKE 'v:3%' AND method <> '' ORDER BY updated_at");
  const map = new Map<string, PayoutInfo>();
  for (const row of r.rows) {
    const info = toLink(row).info;
    if (info) map.set(String(row.seller_key).slice(2), info);
  }
  return map;
}

/** Lo que ve quien abre el enlace. */
export async function openPayLink(token: string): Promise<{ order: CatalogOrder; link: PayLink; target: PayoutInfo | null } | null> {
  if (!/^[\w-]{20,40}$/.test(token)) return null;
  const d = await db();
  const r = await d.execute({ sql: "SELECT * FROM seller_pay_links WHERE token = ?", args: [token] });
  if (!r.rows[0]) return null;
  const order = await getOrderById(Number(r.rows[0].order_id));
  // Si ya cambió quién vendió, el enlace de la persona anterior deja de servir.
  if (!order || sellerKey(order) !== String(r.rows[0].seller_key)) return null;
  const link = toLink(r.rows[0]);
  return { order, link, target: await payTarget(order, link) };
}

/** Guarda lo que escribió el vendedor. Devuelve el motivo si no se puede. */
export async function savePayData(token: string, data: Omit<PayoutInfo, "updatedAt">): Promise<string> {
  const open = await openPayLink(token);
  if (!open) return "Este enlace ya no sirve. Escríbenos por WhatsApp.";
  const { order } = open;
  if (order.payoutStatus !== "pendiente") return "Ya empezamos tu pago. Si hay un error en los datos, escríbenos por WhatsApp.";
  if (order.sellerId) {
    // Con cuenta: el enlace solo sirve para darlos la primera vez; cambiarlos pide iniciar sesión.
    if (await getPayoutInfo(order.sellerId)) return "Tu cuenta ya tiene datos de pago. Para cambiarlos, entra a tu cuenta.";
    await savePayoutInfo(order.sellerId, data);
    return "";
  }
  const d = await db();
  await d.execute({
    sql: "UPDATE seller_pay_links SET method = ?, bank = ?, account_type = ?, account_number = ?, holder = ?, document = ?, updated_at = ? WHERE token = ?",
    args: [data.method, data.bank, data.accountType, data.accountNumber, data.holder, data.document, Date.now(), token],
  });
  return "";
}

export type PayMailResult = "sent" | "no-email" | "off" | "fail";

/** Correo que le pide a quien vendió dónde consignarle, con su enlace. `email` solo se usa si no tiene cuenta. */
export async function sendPayRequest(o: CatalogOrder, email = ""): Promise<PayMailResult> {
  try {
    const link = await ensurePayLink(o);
    if (!link) return "no-email";
    const d = await db();
    let to = email.trim().toLowerCase() || link.email;
    let who = o.ownerName;
    if (o.sellerId) {
      const u = await d.execute({ sql: "SELECT username, display_name, email FROM users WHERE id = ?", args: [o.sellerId] });
      to = String(u.rows[0]?.email ?? "");
      who = String(u.rows[0]?.display_name || u.rows[0]?.username || "");
    } else if (isEmail(to)) {
      await d.execute({ sql: "UPDATE seller_pay_links SET email = ? WHERE order_id = ?", args: [to, o.id] });
    }
    if (!isEmail(to)) return "no-email";
    if (!isEmailConfigured()) return "off";
    const par = `${o.brand} ${o.productName}`.trim().replace(/^(\S+) \1 /, "$1 ");
    const amount = formatPrice(payAmount(o));
    const res = await sendEmail({
      to,
      subject: `Vendiste tu ${par}: ¿dónde te consignamos ${amount}?`,
      body: [
        "# ¿Dónde te ==consignamos==?",
        "",
        `Hola ${who.split(" ")[0]}, vendiste tu **${par}**${o.size && o.size !== "Única" ? ` (talla ${o.size})` : ""}. Vas a recibir **${amount}**.`,
        "",
        "Déjanos tu Nequi o tu cuenta Bancolombia. Toma menos de un minuto y no tienes que iniciar sesión.",
        "",
        `[boton: Dejar mis datos de pago | ${payLinkUrl(link.token)}]`,
        "",
        `El pago se hace cuando el par pasa la verificación y se entrega, y tarda ${PAYOUT_WINDOW}.`,
        "",
        "Este enlace es solo tuyo: no lo compartas.",
        "",
        "**Equipo Pitsneakers**",
      ].join("\n"),
    });
    return res.ok ? "sent" : "fail";
  } catch (e) {
    console.error("[cobro] pedir datos de pago:", e);
    return "fail";
  }
}

/** Después de anotar quién vendió: guarda su correo y, si se pidió y aún no hay datos, le manda el enlace. */
export async function afterSellerSaved(orderId: number, fd: FormData): Promise<void> {
  const o = await getOrderById(orderId);
  if (!o) return;
  const link = await ensurePayLink(o);
  if (!link) return;
  const email = String(fd.get("ownerEmail") ?? "").trim().toLowerCase().slice(0, 120);
  if (!o.sellerId && isEmail(email)) await (await db()).execute({ sql: "UPDATE seller_pay_links SET email = ? WHERE order_id = ?", args: [email, o.id] });
  if (fd.get("askPay") === "on" && !(await payTarget(o, link))) await sendPayRequest(o, email);
}
