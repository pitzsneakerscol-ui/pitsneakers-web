import { encargoOpen } from "@/lib/encargo-shared";
import { isToShip } from "@/lib/fulfillment-shared";
import { isVerified } from "@/lib/verification-shared";
import type { CatalogOrder } from "@/lib/catalog-orders";

/** Lo que sigue en un pedido, en pocas palabras. `mine`: le toca al dueño; si no, solo hay que esperar o ya terminó. */
export interface NextStep {
  text: string;
  mine: boolean;
}

/** El dueño todavía no le ha pagado al revendedor un par ya entregado. */
export const payoutDue = (o: CatalogOrder) => o.status === "pagado" && Boolean(o.sellerId) && o.payoutStatus !== "pagado" && o.fulfillment === "entregado";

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
    if (o.sellerId && !o.sellerConfirmedAt) return { text: "Confirmar al vendedor", mine: true };
    if (!isVerified(o.verifChecks)) return { text: "Verificar el par", mine: true };
    if (o.delivery === "recogida") return { text: "Avisar que está listo", mine: true };
    if (o.tracking) return { text: "Marcar como despachado", mine: true };
    return { text: o.shipAddress ? "Generar la guía" : "Pedir la dirección", mine: true };
  }
  if (o.fulfillment === "despachado") return { text: o.delivery === "recogida" ? "Esperar que lo recojan" : "En camino", mine: false };
  if (payoutDue(o)) return { text: "Pagar al vendedor", mine: true };
  return { text: "Entregado", mine: false };
}
