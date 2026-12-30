/** Pedido creado a mano por el dueño (venta cerrada por WhatsApp o Instagram): opciones del formulario del admin. Sin dependencias del servidor. */

/** Por dónde se cerró la venta. Se guarda como medio de pago del pedido y sale como etiqueta en la lista. */
export const SALE_CHANNELS = ["WhatsApp", "Instagram"] as const;
export type SaleChannel = (typeof SALE_CHANNELS)[number];
export const isSaleChannel = (v: string): v is SaleChannel => (SALE_CHANNELS as readonly string[]).includes(v);

/** Canal de un pedido creado a mano, a partir de su medio de pago; "" si se pagó en la página. */
export const manualChannel = (paymentMethod: string): SaleChannel | "" => SALE_CHANNELS.find((c) => paymentMethod.startsWith(c)) ?? "";

/** Id de producto de un par que no está en la página (se vendió por fuera y solo existe en el pedido). */
export const OFF_CATALOG_ID = "FUERA";

/** Tipo de mensaje que se le manda al cliente; cada uno deja el pedido en el paso que corresponde. */
export const MESSAGE_TYPES = [
  ["confirmada", "Compra confirmada"],
  ["en_camino", "Tu par va en camino a verificación"],
  ["recibido", "Recibimos tu par"],
  ["verificado", "Tu par fue verificado"],
  ["despachado", "Tu pedido fue despachado (con guía)"],
  ["entregado", "Tu pedido fue entregado"],
] as const;

export type MessageType = (typeof MESSAGE_TYPES)[number][0];

export const isMessageType = (v: string): v is MessageType => MESSAGE_TYPES.some(([k]) => k === v);

/** Par del catálogo reducido a lo que necesita el buscador del formulario. */
export interface SaleProduct {
  id: string;
  name: string;
  brand: string;
  colorway: string;
  price: number;
  sizes: string[];
  condition: string;
  image: string;
}

export type SaleState = { error?: string };

/** Cliente y datos de envío de un pedido anterior, para copiarlos a otro pedido sin volver a escribirlos. */
export interface SaleCopy {
  ref: string;
  name: string;
  email: string;
  phone: string;
  department: string;
  city: string;
  address: string;
  complement: string;
  document: string;
  notes: string;
  postal: string;
}

const copyNorm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Si dos pedidos son del mismo cliente: mismo celular o mismo nombre. */
export function sameBuyer(a: { buyerName: string; buyerPhone: string }, b: { buyerName: string; buyerPhone: string }): boolean {
  const pa = a.buyerPhone.replace(/\D/g, "").slice(-10);
  const pb = b.buyerPhone.replace(/\D/g, "").slice(-10);
  if (pa.length === 10 && pa === pb) return true;
  const na = copyNorm(a.buyerName);
  return na.length > 2 && na === copyNorm(b.buyerName);
}

/**
 * Pedidos de los que se pueden copiar los datos de envío: con dirección completa y entrega a domicilio. Si el mismo cliente
 * tiene varios pedidos a la misma dirección, queda solo el más reciente (la lista llega del más nuevo al más viejo).
 */
export function copySources<T extends { delivery: string; buyerName: string; buyerPhone: string; buyerCity: string; shipDepartment: string; shipAddress: string }>(orders: T[], anyDelivery = false): T[] {
  const seen = new Set<string>();
  return orders.filter((o) => {
    const complete = o.delivery !== "recogida" && Boolean(o.shipAddress && o.shipDepartment && o.buyerCity);
    // Para un pedido nuevo (`anyDelivery`) sirve cualquier cliente, también el que recoge o no dejó dirección.
    if (anyDelivery ? !o.buyerName.trim() : !complete) return false;
    const key = [copyNorm(o.buyerName), o.buyerPhone.replace(/\D/g, "").slice(-10), copyNorm(o.shipAddress), copyNorm(o.buyerCity)].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Cookie que recuerda que el visitante ya dejó su correo para entrar a Black Friday (un año). */
export const BF_COOKIE = "pit_bf";

/** Quién vendió el par: alguien de la comunidad (sus datos escritos), un vendedor con cuenta, la casa, o el que lo publicó en la página. */
export type SellerChoice = "" | "vendedor" | "cuenta" | "casa" | "revendedor";

/** Para elegir al vendedor sin volver a escribirlo: cuentas de la página y gente de la comunidad que ya vendió. */
export interface SellerOptions {
  /** `payTo`: dónde consignarle ("Nequi ···· 1234"), o "" si todavía no lo ha dicho. */
  accounts: { id: number; name: string; payTo: string }[];
  known: { name: string; phone: string; document: string; payTo: string }[];
}
