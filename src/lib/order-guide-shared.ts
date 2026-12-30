import type { CatalogOrder } from "@/lib/catalog-orders";
import { encargoOpen } from "@/lib/encargo-shared";
import { manualChannel } from "@/lib/sale-shared";

/** Cuántas guías se compran como máximo en una sola tanda (cada una tarda varios segundos en Skydropx). */
export const MAX_BULK_GUIDES = 12;

type GuideFields = Pick<CatalogOrder, "status" | "delivery" | "fulfillment" | "skyShipmentId" | "paymentMethod" | "tracking" | "shipAddress" | "shipDepartment" | "buyerPhone" | "shipPostal" | "encStep" | "encBalanceAt">;

/**
 * Por qué a un pedido todavía no se le puede comprar la guía sin escribir nada más (vacío si está listo).
 * Lo usan la lista (para saber cuáles entran en "generar varias guías") y la acción que las compra.
 */
export function guideBlock(o: GuideFields): string {
  if (o.status !== "pagado") return "no está pagado";
  if (encargoOpen(o)) return "es un encargo con el restante por pagar";
  if (o.delivery === "recogida") return "es de recogida en el punto";
  if (o.fulfillment === "entregado") return "ya está entregado";
  if (o.skyShipmentId) return "ya tiene guía";
  if (manualChannel(o.paymentMethod) && o.tracking) return "ya tiene una guía escrita a mano";
  if (!o.shipAddress || !o.shipDepartment) return "le falta la dirección";
  if (o.buyerPhone.replace(/\D/g, "").length < 10) return "le falta el celular";
  if (!/^[0-9]{4,8}$/.test(o.shipPostal)) return "le falta el código postal";
  return "";
}
