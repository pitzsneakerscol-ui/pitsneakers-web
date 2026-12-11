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

/** Cookie que recuerda que el visitante ya dejó su correo para entrar a Black Friday (un año). */
export const BF_COOKIE = "pit_bf";
