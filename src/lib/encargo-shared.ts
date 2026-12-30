import { isToShip, isLate, type Fulfillment } from "@/lib/fulfillment-shared";

/**
 * Encargos: pares que se piden para un cliente con un abono. Siguen su propio recorrido (Estados Unidos → aduana → Colombia)
 * y, cuando el cliente paga el restante, entran al despacho normal de los pedidos. Sin dependencias del servidor.
 */

/** Pasos del encargo antes del despacho, en orden. "" = no es un encargo. */
export const ENCARGO_STEPS = ["pedido", "usa", "aduana", "colombia", "pagado"] as const;
export type EncargoStep = (typeof ENCARGO_STEPS)[number];

export const isEncargoStep = (v: string): v is EncargoStep => (ENCARGO_STEPS as readonly string[]).includes(v);

export const ENCARGO_LABEL: Record<EncargoStep, string> = {
  pedido: "Encargo: par pedido",
  usa: "Encargo: en Estados Unidos",
  aduana: "Encargo: enviado a nuestro punto",
  colombia: "Encargo: falta el restante",
  pagado: "Encargo pagado",
};

export const ENCARGO_CLS: Record<EncargoStep, string> = {
  pedido: "bg-amber-100 text-amber-800",
  usa: "bg-sky-100 text-sky-800",
  aduana: "bg-violet-100 text-violet-800",
  colombia: "bg-accent/10 text-accent",
  pagado: "bg-emerald-100 text-emerald-800",
};

/** Paso del envío con el que queda guardado el pedido en cada paso del encargo (lo usan las listas y los conteos). */
export const ENCARGO_FULFILLMENT: Record<EncargoStep, "por_preparar" | "hacia_verificacion" | "preparando"> = {
  pedido: "por_preparar",
  usa: "hacia_verificacion",
  aduana: "hacia_verificacion",
  colombia: "preparando",
  pagado: "preparando",
};

/** Fechas en que llegó a cada paso (en milisegundos). */
export type EncargoDates = Partial<Record<EncargoStep, number>>;

export function parseEncargoDates(raw: unknown): EncargoDates {
  try {
    const o = JSON.parse(String(raw || "{}")) as Record<string, unknown>;
    return Object.fromEntries(ENCARGO_STEPS.filter((k) => Number(o[k]) > 0).map((k) => [k, Number(o[k])])) as EncargoDates;
  } catch {
    return {};
  }
}

interface EncargoFields {
  amount: number;
  encStep: "" | EncargoStep;
  encDeposit: number;
  encBalanceAt: number | null;
}

export const isEncargo = (o: Pick<EncargoFields, "encStep">): boolean => o.encStep !== "";

/** El encargo todavía no está pagado completo: no se le puede comprar guía ni despachar. */
export const encargoOpen = (o: Pick<EncargoFields, "encStep" | "encBalanceAt">): boolean => o.encStep !== "" && o.encBalanceAt === null;

/** Lo que falta por pagar (0 si no es un encargo o ya se pagó). */
export const encargoBalance = (o: EncargoFields): number => (encargoOpen(o) ? Math.max(0, o.amount - o.encDeposit) : 0);

/** Lo que el cliente ha pagado de verdad: en un encargo abierto, solo el abono. */
export const collectedAmount = (o: EncargoFields): number => (encargoOpen(o) ? o.encDeposit : o.amount);

interface ShipFields extends Pick<EncargoFields, "encStep" | "encBalanceAt"> {
  fulfillment: Fulfillment;
  paidAt: number | null;
  createdAt: number;
}

/** Pedido listo para que el equipo lo despache. Un encargo entra aquí solo cuando el cliente ya pagó el restante. */
export const needsShipping = (o: ShipFields): boolean => isToShip(o.fulfillment) && !encargoOpen(o);

/** Atrasado: las horas de un encargo corren desde que se pagó el restante, no desde el abono. */
export const isLateOrder = (o: ShipFields): boolean => !encargoOpen(o) && isLate(o.fulfillment, o.encBalanceAt ?? o.paidAt, o.createdAt);

/** Pago en línea del restante: lleva la referencia del pedido más un sufijo distinto en cada intento (Wompi no deja repetirla). */
const BALANCE_REF = /^(PITS-[A-Z0-9]{7})-R[A-Z0-9]{6,12}$/;
export const balanceReference = (reference: string, now: number) => `${reference}-R${now.toString(36).toUpperCase()}`;
export const orderOfBalanceRef = (ref: string): string | null => BALANCE_REF.exec(ref)?.[1] ?? null;
