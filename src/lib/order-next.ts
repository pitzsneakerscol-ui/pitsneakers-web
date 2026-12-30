import { encargoOpen } from "@/lib/encargo-shared";
import { isToShip } from "@/lib/fulfillment-shared";
import { isVerified } from "@/lib/verification-shared";
import { manualChannel } from "@/lib/sale-shared";
import type { CatalogOrder } from "@/lib/catalog-orders";

/** Lo que sigue en un pedido, en pocas palabras. `mine`: le toca al dueño; si no, solo hay que esperar o ya terminó. */
export interface NextStep {
  text: string;
  mine: boolean;
}

type Seller = Pick<CatalogOrder, "status" | "sellerId" | "payoutStatus" | "payoutAmount" | "ownerKind" | "ownerPayout">;

/** Lo que recibe quien vendió el par, tenga cuenta en la página o no (0 = es de la casa o no se ha anotado quién fue). */
export const sellerReceives = (o: Seller) => (o.ownerKind === "vendedor" ? o.ownerPayout : o.sellerId ? o.payoutAmount : 0);

/** A quien vendió el par todavía no se le ha pagado completo. */
export const owesSeller = (o: Seller) => o.status === "pagado" && (Boolean(o.sellerId) || sellerReceives(o) > 0) && o.payoutStatus !== "pagado";

/** Lo mismo, pero ya entregado: toca pagarle. */
export const payoutDue = (o: Seller & Pick<CatalogOrder, "fulfillment">) => owesSeller(o) && o.fulfillment === "entregado";

/** Venta cerrada por chat en la que nadie ha anotado quién la hizo. */
export const sellerMissing = (o: Seller & Pick<CatalogOrder, "paymentMethod">) => o.status === "pagado" && Boolean(manualChannel(o.paymentMethod)) && !o.sellerId && !o.ownerKind;

export function nextStep(o: CatalogOrder): NextStep {
  if (o.status === "pendiente") return { text: "Esperando el pago", mine: false };
  if (o.status !== "pagado") return { text: o.status === "error" ? "Revisar el pago" : "Pago no realizado", mine: o.status === "error" };
  if (encargoOpen(o)) {
    if (o.encStep === "pedido") return { text: "Esperar que llegue a EE. UU.", mine: false };
    if (o.encStep === "usa") return { text: "Enviar a nuestro punto", mine: true };
    if (o.encStep === "aduana") return { text: "Esperar que llegue a Colombia", mine: false };
    return { text: "Cobrar el restante", mine: true };
  }
  if (o.fulfillment === "incidencia") return { text: "Resolver el problema", mine: true };
  if (isToShip(o.fulfillment)) {
    // Solo si se vendió en la página: en una venta por chat el vendedor ya sabe, porque la cerró él.
    if (o.sellerId && !o.sellerConfirmedAt && !manualChannel(o.paymentMethod)) return { text: "Confirmar al vendedor", mine: true };
    if (!isVerified(o.verifChecks)) return { text: "Verificar el par", mine: true };
    if (o.delivery === "recogida") return { text: "Avisar que está listo", mine: true };
    if (o.tracking) return { text: "Marcar como despachado", mine: true };
    return { text: o.shipAddress ? "Generar la guía" : "Pedir la dirección", mine: true };
  }
  if (o.fulfillment === "despachado") return { text: o.delivery === "recogida" ? "Esperar que lo recojan" : "En camino", mine: false };
  if (payoutDue(o)) return { text: "Pagar al vendedor", mine: true };
  return { text: "Entregado", mine: false };
}
