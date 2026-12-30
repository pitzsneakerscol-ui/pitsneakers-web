import { siteConfig } from "@/config/site";
import { COURIER_NEAR, DIRECT_CARRIER, isMessenger, shortDay } from "@/lib/fulfillment-shared";
import { pickupAddress } from "@/lib/delivery-shared";
import { isVerified } from "@/lib/verification-shared";
import { PAYOUT_WINDOW } from "@/lib/payout-shared";
import { formatPrice } from "@/lib/format";
import type { CatalogOrder } from "@/lib/catalog-orders";
import { ENCARGO_STEPS, encargoBalance, isEncargo } from "@/lib/encargo-shared";

/** Pasos del pedido que ve el comprador (página de seguimiento y correos). Sin dependencias del servidor. */
export interface Step {
  title: string;
  text: string;
  /** dato destacado debajo del texto (guía, fecha) */
  extra?: string;
  done: boolean;
}

/** Lo último que reporta la transportadora, solo en las etapas que le dicen algo útil al comprador. */
export const LIVE: Record<string, string> = {
  picked_up: "Recogido por la transportadora",
  in_transit: "En tránsito",
  last_mile: "En ruta de entrega",
  delivery_attempt: "Intento de entrega: la transportadora volverá a intentarlo",
  delivered_to_branch: "Disponible para recoger en sucursal",
  [COURIER_NEAR]: "El mensajero está por llegar",
};

/**
 * Pasos de un encargo: el abono, el punto de Estados Unidos, la aduana, el punto de Colombia, el pago del restante y, desde ahí,
 * el despacho y la entrega de cualquier pedido (`tail` son esos dos últimos pasos).
 */
function encargoStepsFor(o: CatalogOrder, tail: Step[]): Step[] {
  const at = ENCARGO_STEPS.indexOf(o.encStep || "pedido");
  const has = (k: (typeof ENCARGO_STEPS)[number]) => at >= ENCARGO_STEPS.indexOf(k);
  const day = (k: (typeof ENCARGO_STEPS)[number]) => (has(k) && o.encDates[k] ? shortDay(o.encDates[k]!) : undefined);
  const balance = encargoBalance(o);
  const send = o.delivery === "recogida" ? "entregártelo" : "enviártelo";
  return [
    { title: "Encargo confirmado", text: "Recibimos tu abono y ya estamos pidiendo tu par.", extra: day("pedido"), done: true },
    {
      title: "En nuestro punto de Estados Unidos",
      text: has("usa") ? "Tu par llegó a nuestro punto de verificación en Estados Unidos y le tomamos fotos." : "Tu par llega primero a nuestro punto de verificación en Estados Unidos. Ahí le tomamos fotos y te las mandamos.",
      extra: day("usa"),
      done: has("usa"),
    },
    {
      title: "Enviado a nuestro punto",
      text: has("colombia")
        ? "Tu par pasó la aduana y entró a Colombia."
        : has("aduana")
          ? "Tu par viene hacia Colombia y tiene que pasar por el proceso de aduana. Los tiempos de la aduana no dependen de nosotros; te avisamos apenas salga."
          : "Después viaja a Colombia y pasa por el proceso de aduana.",
      extra: has("colombia") ? undefined : day("aduana"),
      done: has("colombia"),
    },
    {
      title: "En nuestro punto de Colombia",
      text: has("colombia") ? "Tu par está en nuestro punto de verificación en Colombia. Lo revisamos y le tomamos fotos con su caja." : "Aquí lo revisamos otra vez y te mandamos fotos del par y de la caja.",
      extra: day("colombia"),
      done: has("colombia"),
    },
    {
      title: "Pago del restante",
      text: has("pagado") ? "Recibimos el restante: tu encargo está pagado completo." : has("colombia") ? `Con el pago del restante queda listo para ${send}.` : `Se paga cuando veas las fotos de tu par en Colombia, antes de ${send}.`,
      extra: has("pagado") ? day("pagado") : balance > 0 ? `Restante: ${formatPrice(balance)}` : undefined,
      done: has("pagado"),
    },
    ...tail,
  ];
}

/** Pasos con una explicación debajo de cada uno, a partir del seguimiento del pedido. */
export function stepsFor(o: CatalogOrder): Step[] {
  const steps = baseStepsFor(o);
  return isEncargo(o) ? encargoStepsFor(o, steps.slice(3)) : steps;
}

function baseStepsFor(o: CatalogOrder): Step[] {
  const f = o.fulfillment;
  const shipped = f === "despachado" || f === "entregado" || (f === "incidencia" && o.shippedAt !== null);
  const delivered = f === "entregado";
  // El par ya llegó a nuestro punto de verificación (o ya estaba aquí) cuando se está revisando o ya salió.
  const arrived = f === "preparando" || shipped;
  // Verificado y empacado: ya salió, o está en el punto de verificación con la revisión completa guardada.
  const packed = shipped || (f === "preparando" && isVerified(o.verifChecks));
  const direct = isMessenger(o);
  // El comprador recoge en el punto de verificación: "despachado" significa "listo para recoger".
  const pickup = o.delivery === "recogida";

  return [
    {
      title: "Pedido confirmado",
      text: "¡Listo! Recibimos tu pago y tu pedido está confirmado.",
      extra: o.paidAt ? shortDay(o.paidAt) : undefined,
      done: true,
    },
    {
      title: "En camino a nuestro punto de verificación",
      text: arrived
        ? "Tu par ya está en nuestro punto de verificación."
        : f === "hacia_verificacion"
          ? `Tu par viene en camino a nuestro punto de verificación, donde lo revisamos antes de ${pickup ? "entregártelo" : "enviártelo"}.`
          : `Tu par llega a nuestro punto de verificación, donde lo revisamos antes de ${pickup ? "entregártelo" : "enviártelo"}.`,
      done: arrived,
    },
    {
      title: "Verificado y empacado",
      text: packed
        ? "Revisamos tu par a fondo y lo dejamos empacado."
        : f === "preparando"
          ? "Estamos revisando tu par y empacándolo con cuidado."
          : "Cada par pasa por revisión física y autenticación antes de salir.",
      extra: o.verifAt && isVerified(o.verifChecks) ? `Verificado el ${shortDay(o.verifAt)} · ${o.verifChecks.length} puntos revisados` : undefined,
      done: packed,
    },
    {
      title: pickup ? "Listo para recoger" : direct ? (shipped ? "Salió con nuestro mensajero" : "Sale con nuestro mensajero") : "Entregado a la transportadora",
      text: pickup
        ? shipped
          ? `Tu pedido está listo. Recógelo en nuestro punto de verificación en ${siteConfig.verificationPoint.city}: ${pickupAddress()}. Escríbenos por WhatsApp para coordinar el día y la hora, y lleva tu documento de identidad.`
          : `Cuando esté verificado te avisamos para que lo recojas en nuestro punto de verificación en ${siteConfig.verificationPoint.city}.`
        : shipped
          ? direct
            ? o.skyStatus === COURIER_NEAR && !delivered ? "Nuestro mensajero está a pocos minutos de tu dirección." : "Nuestro mensajero ya tiene tu paquete y va hacia tu dirección."
            : `Tu pedido salió con ${o.carrier || "la transportadora"}.${o.tracking ? " Con el número de guía puedes ver el recorrido en su página." : ""}`
          : direct ? "Cuando salga nuestro mensajero te avisamos por correo." : "Cuando salga te mandamos la guía por correo.",
      extra: pickup ? (shipped && o.shippedAt ? shortDay(o.shippedAt) : undefined) : shipped ? [o.shippedAt ? shortDay(o.shippedAt) : "", !direct && o.tracking ? `Guía ${o.tracking}` : "", !delivered ? (LIVE[o.skyStatus] ?? "") : ""].filter(Boolean).join(" · ") || undefined : undefined,
      done: shipped,
    },
    {
      title: pickup ? "Recogido" : "Entregado en tu dirección",
      text: delivered ? (pickup ? "Recogiste tu pedido. ¡A estrenar!" : "Tu pedido llegó. ¡A estrenar!") : `Cuando lo tengas, etiquétanos en Instagram ${siteConfig.instagramHandle}: nos encanta ver tus pares.`,
      extra: delivered && o.deliveredAt ? shortDay(o.deliveredAt) : undefined,
      done: delivered,
    },
  ];
}

/**
 * Pasos de la primera etapa (correos de confirmación, llegada a verificación y verificado): terminan en el despacho.
 * Lo que pasa después de que el paquete sale lo cuenta el recorrido de la guía (shippingSteps).
 */
export function verificationSteps(o: CatalogOrder): Step[] {
  // Se corta en el despacho: es el penúltimo paso (después solo queda la entrega).
  const steps = stepsFor(o).slice(0, -1);
  const i = steps.length - 1;
  const last = steps[i];
  if (isMessenger(o)) steps[i] = { ...last, title: "Sale con nuestro mensajero" };
  else if (o.delivery !== "recogida") steps[i] = { ...last, title: "Despachado" };
  return steps;
}

/** Estados de la transportadora en los que el paquete ya va viajando (o más adelante). */
const MOVING = new Set(["in_transit", "last_mile", "delivery_attempt", "delivered_to_branch", "delivered"]);
/** Estados en los que el paquete ya está en la ciudad de destino: en reparto, con intento fallido o esperando en sucursal. */
const NEAR = new Set(["last_mile", "delivery_attempt", "delivered_to_branch", "delivered"]);

/**
 * Recorrido de la guía, para los correos que salen desde que el pedido se despacha: despachado, en camino, en reparto y entregado.
 * Se arma con lo último que reportó la transportadora (Skydropx). Un pedido entregado deja todos los pasos hechos.
 */
export function shippingSteps(o: CatalogOrder): Step[] {
  const delivered = o.fulfillment === "entregado";
  const sky = o.skyStatus;
  const moving = delivered || MOVING.has(sky);
  const near = delivered || NEAR.has(sky);
  const carrier = o.carrier || "la transportadora";
  return [
    {
      title: "Despachado",
      text: `Tu paquete salió de nuestro punto de verificación con ${carrier}.`,
      extra: [o.shippedAt ? shortDay(o.shippedAt) : "", o.tracking ? `Guía ${o.tracking}` : ""].filter(Boolean).join(" · ") || undefined,
      done: true,
    },
    {
      title: "En camino",
      text: moving ? "Tu paquete va viajando hacia tu ciudad." : `${carrier} lo recoge y arranca el viaje hacia tu ciudad.`,
      done: moving,
    },
    {
      title: sky === "delivered_to_branch" && !delivered ? "Disponible en sucursal" : "En reparto",
      text:
        sky === "delivered_to_branch" && !delivered
          ? `Tu paquete te espera en una sucursal de ${carrier}. Lleva tu cédula y el número de guía.`
          : sky === "delivery_attempt" && !delivered
            ? "La transportadora intentó entregarlo y no pudo. Volverá a intentarlo."
            : near
              ? "Tu paquete ya está en tu ciudad y va en ruta de entrega."
              : "Cuando llegue a tu ciudad sale a ruta de entrega.",
      done: near,
    },
    {
      title: "Entregado",
      text: delivered ? "Tu pedido llegó. ¡A estrenar!" : "Cuando lo recibas te pedimos que nos cuentes cómo te fue.",
      extra: delivered && o.deliveredAt ? shortDay(o.deliveredAt) : undefined,
      done: delivered,
    },
  ];
}

/**
 * Recorrido de una entrega con mensajero propio (sin guía): lo marca el equipo a mano en el panel.
 * Verificado y empacado → salió el mensajero → está por llegar → entregado.
 */
export function messengerSteps(o: CatalogOrder): Step[] {
  const delivered = o.fulfillment === "entregado";
  const near = delivered || o.skyStatus === COURIER_NEAR;
  return [
    { title: "Verificado y empacado", text: "Revisamos tu par a fondo y lo dejamos empacado.", done: true },
    {
      title: "Salió con nuestro mensajero",
      text: "Nuestro mensajero ya tiene tu paquete y va hacia tu dirección.",
      extra: o.shippedAt ? shortDay(o.shippedAt) : undefined,
      done: true,
    },
    {
      title: "Está por llegar",
      text: near ? "El mensajero está a pocos minutos de tu dirección." : "Te avisamos cuando esté a pocos minutos de tu dirección.",
      done: near,
    },
    {
      title: "Entregado",
      text: delivered ? "Tu pedido llegó. ¡A estrenar!" : "Cuando lo recibas te pedimos que nos cuentes cómo te fue.",
      extra: delivered && o.deliveredAt ? shortDay(o.deliveredAt) : undefined,
      done: delivered,
    },
  ];
}

/**
 * Los mismos pasos, vistos por el revendedor dueño del par: sin datos del comprador y con un último paso, el pago a él.
 * `hasPayoutInfo` indica si ya dejó dónde consignarle (sin eso no se le puede pagar).
 */
export function sellerStepsFor(o: CatalogOrder, hasPayoutInfo: boolean): Step[] {
  const f = o.fulfillment;
  const shipped = f === "despachado" || f === "entregado" || (f === "incidencia" && o.shippedAt !== null);
  const delivered = f === "entregado";
  const arrived = f === "preparando" || shipped;
  const packed = shipped || (f === "preparando" && isVerified(o.verifChecks));
  const direct = o.carrier === DIRECT_CARRIER;
  const pickup = o.delivery === "recogida";
  const paidOut = o.payoutStatus === "pagado";
  const inProcess = o.payoutStatus === "en_proceso";

  return [
    {
      title: "Venta confirmada",
      text: "El cliente ya pagó tu par. Es una venta segura.",
      extra: o.paidAt ? shortDay(o.paidAt) : undefined,
      done: true,
    },
    {
      title: "En camino a nuestro punto de verificación",
      text: arrived
        ? "Tu par ya está en nuestro punto de verificación."
        : f === "hacia_verificacion"
          ? "Tu par va en camino a nuestro punto de verificación, donde lo revisamos antes de enviarlo."
          : o.sellerConfirmedAt
            ? "Confirmamos tu venta: deja tu par en nuestro punto de verificación. El envío tiene que llegar pago."
            : "Estamos confirmando tu venta. Te avisamos con la dirección del punto de verificación donde dejar el par.",
      extra: !arrived && o.sellerConfirmedAt ? `Confirmada el ${shortDay(o.sellerConfirmedAt)}` : undefined,
      done: arrived,
    },
    {
      title: "Verificado y empacado",
      text: packed
        ? "Revisamos el par a fondo y quedó empacado."
        : f === "preparando"
          ? "Estamos revisando tu par y empacándolo con cuidado."
          : "Cada par pasa por revisión física y autenticación antes de salir.",
      extra: o.verifAt && isVerified(o.verifChecks) ? `Verificado el ${shortDay(o.verifAt)} · ${o.verifChecks.length} puntos revisados` : undefined,
      done: packed,
    },
    {
      title: pickup ? "Listo para entregar al comprador" : direct ? "Entrega coordinada" : "Entregado a la transportadora",
      text: pickup
        ? shipped
          ? "El comprador recoge su pedido en nuestro punto de verificación."
          : "El comprador recoge en nuestro punto de verificación: aquí verás cuando esté listo."
        : shipped
          ? direct
            ? "Lo entregamos directamente al comprador."
            : `El pedido salió con ${o.carrier || "la transportadora"}.`
          : "Cuando salga lo verás aquí.",
      extra: pickup ? (shipped && o.shippedAt ? shortDay(o.shippedAt) : undefined) : shipped ? [o.shippedAt ? shortDay(o.shippedAt) : "", !direct && o.tracking ? `Guía ${o.tracking}` : "", !direct && !delivered ? (LIVE[o.skyStatus] ?? "") : ""].filter(Boolean).join(" · ") || undefined : undefined,
      done: shipped,
    },
    {
      title: "Entregado al comprador",
      text: delivered ? (pickup ? "El comprador ya recogió su par." : "El comprador ya recibió su par.") : pickup ? "Cuando lo recoja lo marcamos aquí." : "Cuando llegue a su destino lo marcamos aquí.",
      extra: delivered && o.deliveredAt ? shortDay(o.deliveredAt) : undefined,
      done: delivered,
    },
    {
      title: "Pago a ti",
      text: paidOut
        ? "Ya te consignamos lo de esta venta."
        : inProcess
          ? `Estamos haciendo tu pago. Llega a tu cuenta en ${PAYOUT_WINDOW} desde que lo iniciamos.`
          : hasPayoutInfo
            ? `Pago pendiente. Te consignamos en ${PAYOUT_WINDOW} desde que se entrega el pedido.`
            : "Pago pendiente. Necesitamos tus datos de pago para consignarte: agrégalos en Cuenta.",
      extra: paidOut
        ? `${o.payoutPaidAt ? `${shortDay(o.payoutPaidAt)} · ` : ""}${formatPrice(o.payoutAmount)}`
        : o.payoutAmount > 0
          ? `Recibes ${formatPrice(o.payoutAmount)}`
          : undefined,
      done: paidOut,
    },
  ];
}
