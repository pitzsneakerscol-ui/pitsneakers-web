import type { Product } from "@/types/product";

/** "off" = no se pregunta nada · "aviso" = se pregunta cada semana, sin tocar la página · "activa" = además, lo no confirmado deja de venderse en línea. */
export type StockCheckMode = "off" | "aviso" | "activa";

const norm = (v: string) => v.trim().toLowerCase().replace(",", ".");
/** "Única" y "" son lo mismo: el par no lleva talla. */
const sizeKey = (v: string) => (norm(v) === "única" ? "" : norm(v));

/** Esta talla no la ha confirmado su vendedor: se consulta por WhatsApp antes de vender. */
export function needsConsult(product: Pick<Product, "consult" | "sizes">, size: string): boolean {
  if (!product.consult?.length) return false;
  // Un artículo sin talla se consulta completo, llegue como llegue la talla.
  return product.sizes.length === 0 || product.consult.some((s) => sizeKey(s) === sizeKey(size));
}

export const CONSULT_ERROR = "Estamos confirmando que este par siga disponible. Escríbenos por WhatsApp y te respondemos antes de cobrarte nada.";

const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
const BOGOTA = 5 * HOUR; // Colombia no cambia de hora

/** Medianoche (Bogotá) del lunes de esa semana. */
export function mondayOf(now: number): number {
  const local = now - BOGOTA;
  const day = Math.floor(local / DAY); // 0 = jueves 1 de enero de 1970
  return (day - ((day + 3) % 7)) * DAY + BOGOTA;
}

/** 1 = lunes … 7 = domingo, en Bogotá. */
export const weekdayOf = (now: number): number => Math.floor((now - mondayOf(now)) / DAY) + 1;

/** El lunes de esa semana como texto (2027-01-04): sirve de nombre de la ronda. */
export const weekKey = (now: number): string => new Date(mondayOf(now) - BOGOTA).toISOString().slice(0, 10);

/** Semanas seguidas sin confirmar que un par aguanta antes de esconderse. */
export const HIDE_AFTER = 3;

/** Desde cuándo tiene que estar confirmado un par hoy: hasta el jueves vale la semana pasada; desde el viernes, solo esta. */
export const confirmCutoff = (now: number): number => mondayOf(now) - (weekdayOf(now) >= 5 ? 0 : 7 * DAY);

export type PairState = "ok" | "consult" | "hidden";

export function pairState(confirmedAt: number, now: number): PairState {
  const cut = confirmCutoff(now);
  if (confirmedAt >= cut) return "ok";
  return confirmedAt >= cut - (HIDE_AFTER - 1) * 7 * DAY ? "consult" : "hidden";
}
