"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { addOrderContact } from "@/lib/order-contacts";
import type { CatalogOrder } from "@/lib/catalog-orders";
import { addOrderPhoto, claimGuide, clearGuide, deleteOrderPhoto, deleteOrders, getOrderById, listOrders, orderPhotoIds, photoRoom, releaseGuide, saveGuide, setSkyStatus, saveOrderEmail, saveOrderShipping, setOrderPickup, markSellerConfirmed, saveVerification, setPayoutStatus, updateFulfillment } from "@/lib/catalog-orders";
import { MAX_PHOTO_BYTES, isVerified, parseChecks, parseVerifResult } from "@/lib/verification-shared";
import { createNotification } from "@/lib/notifications";
import { verificationNotice } from "@/lib/verification-notice";
import { CARRIER_LABEL, cancelGuide, createGuide, getGuide, isSkydropxConfigured } from "@/lib/skydropx";
import { COURIER_NEAR, isFulfillment, isMessenger, type Fulfillment } from "@/lib/fulfillment-shared";
import { buyerArrivingEmail, buyerDeliveredEmail, buyerEncargoEmail, buyerOnTheWayEmail, buyerPhotosEmail, buyerReceivedEmail, buyerShippedEmail, buyerVerifiedEmail } from "@/lib/order-emails";
import { currentMailKind, sendOrderEmail, type OrderMailKind } from "@/lib/order-mail-log";
import { after } from "next/server";
import { notifySellerPayout, pushOrderStep, type OrderPushStep } from "@/lib/push-events";
import { isPayoutStatus, type PayoutStatus } from "@/lib/payout-shared";
import { confirmOrderToSeller } from "@/lib/seller-confirm";
import { owesSeller } from "@/lib/order-next";
import { assignOrderSeller, parseOrderSeller } from "@/lib/order-seller";
import { afterSellerSaved } from "@/lib/pay-link";
import { manualChannel } from "@/lib/sale-shared";
import { encargoOpen, type EncargoStep } from "@/lib/encargo-shared";
import { parseShipping } from "@/lib/shipping-shared";
import { isEmail } from "@/lib/reseller-shared";
import { MAX_BULK_GUIDES, guideBlock } from "@/lib/order-guide-shared";

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

const back = (e: string): never => redirect("/admin/pedidos?e=" + encodeURIComponent(e));

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * Si a este pedido se le puede comprar la guía sin intervención: envío a domicilio, pagado, con código postal, no creado a mano
 * (WhatsApp o Instagram) y sin guía. Los creados a mano la compran con el botón de la lista, cuando el dueño quiera.
 */
function canAutoGuide(o: CatalogOrder): boolean {
  return (
    isSkydropxConfigured() &&
    o.status === "pagado" &&
    o.delivery !== "recogida" &&
    Boolean(o.shipAddress) &&
    /^[0-9]{4,8}$/.test(o.shipPostal) &&
    !o.skyShipmentId &&
    o.fulfillment !== "entregado" &&
    !manualChannel(o.paymentMethod)
  );
}

/**
 * Compra la guía en Skydropx para un pedido pagado con envío a domicilio y la guarda. Devuelve el motivo si no se pudo
 * (sin lanzar error), para que quien la llame decida cómo avisar. Es seguro llamarla dos veces: solo una compra la guía.
 */
async function buyGuide(o: CatalogOrder, postalRaw: string): Promise<string | null> {
  const postal = postalRaw.replace(/[^0-9]/g, "");
  if (!isSkydropxConfigured()) return "Skydropx no está conectado: faltan SKYDROPX_CLIENT_ID y SKYDROPX_CLIENT_SECRET en Vercel.";
  if (o.status !== "pagado") return "Solo se compra guía para pedidos pagados.";
  if (encargoOpen(o)) return `${o.reference} es un encargo y el cliente todavía debe el restante: primero registra ese pago.`;
  if (!o.shipAddress || !o.shipDepartment) return "Este pedido no tiene dirección de entrega completa.";
  if (o.buyerPhone.replace(/\D/g, "").length < 10) return "Este pedido no tiene el celular de quien recibe: la transportadora lo exige.";
  if (postal.length < 4 || postal.length > 8) return "Escribe el código postal de entrega (solo números).";
  if (!(await claimGuide(o.id))) return "Este pedido ya tiene una guía o se está generando. Recarga la página.";
  try {
    const g = await createGuide({
      declaredValue: o.amount,
      name: o.buyerName,
      phone: o.buyerPhone,
      // Pedido creado a mano sin correo del cliente: la transportadora exige uno, va el de la tienda.
      email: o.buyerEmail || (process.env.EMAIL_REPLY_TO ?? "").trim() || "info@pitsneakers.com",
      document: o.shipDocument,
      department: o.shipDepartment,
      city: o.buyerCity,
      postalCode: postal,
      address: o.shipAddress,
      complement: o.shipComplement,
      notes: o.shipNotes,
      reference: o.reference,
    });
    if (g.error) throw new Error(g.error);
    await saveGuide(o.id, { shipmentId: g.shipmentId, carrier: CARRIER_LABEL, tracking: g.tracking, labelUrl: g.labelUrl, cost: g.cost, postal });
    return null;
  } catch (err) {
    console.error(`[skydropx] guía fallida ${o.reference} (${o.shipDepartment}/${o.buyerCity}/${postal}):`, err instanceof Error ? err.message : err);
    await releaseGuide(o.id);
    return `No se pudo generar la guía: ${err instanceof Error ? err.message : "error desconocido."}`;
  }
}

/**
 * Guarda la verificación del par al recibirlo: puntos marcados, nota y fotos de recepción (evidencia si hay un reclamo).
 * Las fotos llegan ya reducidas desde el navegador; aquí solo se valida tipo, peso y cupo antes de guardar nada.
 */
export async function verifyOrder(fd: FormData): Promise<void> {
  const admin = await requireAdmin();
  // Pantalla "Verificaciones": solo fotos y un botón. "ok" = darlo por verificado; "fotos" = guardar fotos y seguir revisando.
  // Lo que esa pantalla no muestra (notas, conclusión para el revendedor) se conserva como estaba.
  const quick = fd.get("from") === "verificaciones";
  const mode = !quick ? "" : fd.get("mode") === "fotos" ? "fotos" : "ok";
  const back = (e: string): never => redirect(`${quick ? "/admin/verificaciones" : "/admin/pedidos"}?e=${encodeURIComponent(e)}`);
  const order = await getOrderById(Number(fd.get("id")));
  if (!order) back("No encontré ese pedido.");
  const o = order!;
  if (o.status !== "pagado") back("Solo se verifican pedidos pagados.");
  if (encargoOpen(o)) back(`${o.reference} es un encargo: su verificación y sus fotos se guardan en el paso “Llegó a Colombia”.`);

  const files = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > 0) {
    if (files.length > (await photoRoom(o.id))) back("Ese pedido ya tiene el máximo de fotos. Borra alguna para subir otras.");
    for (const f of files) {
      if (!PHOTO_TYPES.includes(f.type)) back("Las fotos deben ser JPG, PNG o WebP.");
      if (f.size > MAX_PHOTO_BYTES) back("Una foto pesa demasiado. Prueba con otra o súbela de nuevo.");
    }
  }

  const checks = mode === "fotos" ? o.verifChecks : parseChecks(fd.getAll("check").map(String).join(","));
  // Par ya verificado: el dueño puede pedir que las fotos (las nuevas y las ya guardadas) le lleguen al cliente por correo.
  const sendPhotos = mode === "fotos" && fd.get("resend") === "on" && isVerified(o.verifChecks);
  if (sendPhotos && !o.buyerEmail) back(`${o.reference} no tiene correo del cliente: avísale por WhatsApp.`);
  if (mode === "fotos" && files.length === 0 && !(sendPhotos && (await orderPhotoIds(o.id)).length > 0)) back(sendPhotos ? "Sube al menos una foto para enviársela al cliente." : "Elige al menos una foto para guardar.");
  if (mode === "ok") {
    if (!isVerified(checks)) back(`Para dar por verificado ${o.reference} tienen que quedar marcados autenticidad, estado y talla. Si el par tiene un problema, ábrelo en Pedidos.`);
    if (files.length === 0 && (await orderPhotoIds(o.id)).length === 0) back(`Sube al menos una foto de ${o.reference} antes de darlo por verificado: es lo que ve el cliente.`);
  }
  const result = !quick ? parseVerifResult(fd.get("result")) : mode === "ok" && o.sellerId && o.verifResult === "" ? "ok" : o.verifResult;
  await saveVerification(o.id, { checks, by: admin.displayName || admin.username, note: quick ? o.verifNote : text(fd, "note"), result, sellerNote: quick ? o.verifSellerNote : text(fd, "sellerNote") });
  for (const f of files) await addOrderPhoto(o.id, f.type, new Uint8Array(await f.arrayBuffer()));
  // Si se verificó desde la pantalla rápida, el par ya está en el punto: el pedido pasa a "Verificando y empacando"
  // (sin correo aparte de "recibido": el cliente recibe solo el de verificado).
  if (mode === "ok" && (o.fulfillment === "por_preparar" || o.fulfillment === "hacia_verificacion")) {
    await updateFulfillment(o.id, { step: "preparando", carrier: o.carrier, tracking: o.tracking, note: o.shipNote });
  }

  // El revendedor dueño del par sigue la verificación en vivo: se le avisa para que vea las fotos y la conclusión.
  if (fd.get("notifySeller") === "on" && o.sellerId) {
    const par = `${o.brand} ${o.productName}`.replace(/^(\S+) \1 /, "$1 ");
    const n = verificationNotice(par, result, files.length > 0);
    await createNotification(o.sellerId, { kind: "info", title: n.title, body: n.body, href: "/revendedores/pedidos" });
  }

  // Al dar el par por verificado (solo la primera vez) se le avisa al cliente, si el equipo lo pide.
  let emailed = "";
  if (fd.get("notify") === "on" && isVerified(checks) && !isVerified(o.verifChecks)) {
    const fresh = (await getOrderById(o.id)) ?? o;
    const mail = buyerVerifiedEmail(fresh, await orderPhotoIds(o.id));
    const sent = await sendOrderEmail(fresh, "verificado", mail);
    emailed = sent.ok ? "1" : "0";
    after(() => pushOrderStep(fresh, "verificado"));
  }

  if (sendPhotos) {
    const fresh = (await getOrderById(o.id)) ?? o;
    const sent = await sendOrderEmail(fresh, "verificado", buyerPhotosEmail(fresh, await orderPhotoIds(o.id)));
    emailed = sent.ok ? "1" : "0";
  }

  // Al dar el par por verificado (solo la primera vez) se compra sola la guía si el cliente dejó su código postal.
  // Si falla (créditos, dirección…), la verificación ya quedó guardada y se avisa abajo; el botón manual sigue disponible.
  let autoGuide = "";
  if (isVerified(checks) && !isVerified(o.verifChecks) && canAutoGuide(o)) {
    const why = await buyGuide((await getOrderById(o.id)) ?? o, o.shipPostal);
    autoGuide = why ? `&ae=${encodeURIComponent(why)}` : "&ag=1";
  }

  revalidatePath("/admin", "layout");
  revalidatePath(`/pedido/${o.reference}`);
  if (quick) redirect(`/admin/verificaciones?ok=${encodeURIComponent(o.reference)}&v=${mode === "ok" ? "1" : isVerified(o.verifChecks) ? "2" : "0"}${emailed ? `&m=${emailed}` : ""}${autoGuide}`);
  redirect(`/admin/pedidos?ok=${encodeURIComponent(o.reference)}&g=3${emailed ? `&m=${emailed}` : ""}${autoGuide}#${o.reference}`);
}

/** Borra una foto de recepción de un pedido. */
export async function removePhoto(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(fd.get("photo"));
  if (Number.isInteger(id) && id > 0) await deleteOrderPhoto(id);
  revalidatePath("/admin", "layout");
  redirect(`${fd.get("from") === "verificaciones" ? "/admin/verificaciones" : `/admin/pedidos?p=${encodeURIComponent(text(fd, "ref"))}`}#${encodeURIComponent(text(fd, "ref"))}`);
}

/**
 * Agrega o corrige el correo del cliente de un pedido: los creados a mano (WhatsApp o Instagram) o los que quedaron sin correo.
 * El correo que el cliente escribió al pagar en la página no se cambia aquí. Solo lo guarda: no manda ningún aviso.
 */
export async function saveBuyerEmail(fd: FormData): Promise<void> {
  await requireAdmin();
  const home = fd.get("from") === "verificaciones" ? "/admin/verificaciones" : "/admin/pedidos";
  const fail = (e: string): never => redirect(`${home}?e=${encodeURIComponent(e)}`);
  const order = await getOrderById(Number(fd.get("id")));
  if (!order) fail("No encontré ese pedido.");
  const o = order!;
  if (o.buyerEmail && !manualChannel(o.paymentMethod)) fail(`${o.reference} se pagó en la página con el correo que escribió el cliente: ese no se cambia aquí.`);
  const email = text(fd, "email").trim().toLowerCase().slice(0, 120);
  if (!isEmail(email)) fail("Ese correo no es válido. Revisa cómo está escrito.");
  if (!(await saveOrderEmail(o.id, email))) fail("No se guardó el correo. Recarga la página e inténtalo de nuevo.");
  if (o.status === "pagado") await addOrderContact({ ...o, buyerEmail: email });
  revalidatePath("/admin", "layout");
  redirect(`${home}?ok=${encodeURIComponent(o.reference)}&${home.endsWith("verificaciones") ? "v=3" : "g=10"}#${o.reference}`);
}

/**
 * Reenvía al correo actual del cliente el aviso del paso en que va el pedido (despachado con la guía y las fotos, verificado,
 * recibido…). Sirve cuando el correo estaba mal escrito o el aviso no le llegó. No cambia nada del pedido.
 */
export async function resendOrderMail(fd: FormData): Promise<void> {
  await requireAdmin();
  const order = await getOrderById(Number(fd.get("id")));
  if (!order) back("No encontré ese pedido.");
  const o = order!;
  if (!o.buyerEmail) back(`${o.reference} no tiene correo del cliente: agrégalo primero.`);
  const photos = await orderPhotoIds(o.id);
  // "fotos": el correo solo con las fotos de la verificación, para pedidos ya verificados (aunque ya se hayan despachado).
  if (fd.get("what") === "fotos") {
    if (!isVerified(o.verifChecks) || photos.length === 0) back(`${o.reference} no tiene una verificación con fotos para enviar.`);
    const sentPhotos = await sendOrderEmail(o, "verificado", buyerPhotosEmail(o, photos));
    revalidatePath("/admin/pedidos");
    if (!sentPhotos.ok) back(`No se pudieron enviar las fotos de ${o.reference} a ${o.buyerEmail}: avísale por WhatsApp.`);
    redirect(`/admin/pedidos?ok=${encodeURIComponent(o.reference)}&g=12#${o.reference}`);
  }
  const kind = currentMailKind(o);
  if (!kind) back(`${o.reference} todavía no tiene un aviso para reenviar.`);
  const encStep = kind!.startsWith("encargo_") ? (kind!.slice("encargo_".length) as EncargoStep) : null;
  const mail =
    encStep ? buyerEncargoEmail(o, encStep, encStep === "usa" ? await orderPhotoIds(o.id, "usa") : encStep === "colombia" ? photos : [])
    : kind === "despachado" ? buyerShippedEmail(o, photos)
    : kind === "entregado" ? buyerDeliveredEmail(o)
    : kind === "verificado" ? buyerVerifiedEmail(o, photos)
    : kind === "recibido" ? buyerReceivedEmail(o)
    : buyerOnTheWayEmail(o);
  const sent = await sendOrderEmail(o, kind!, mail);
  revalidatePath("/admin/pedidos");
  if (!sent.ok) back(`No se pudo reenviar el correo de ${o.reference} a ${o.buyerEmail}: avísale por WhatsApp.`);
  redirect(`/admin/pedidos?ok=${encodeURIComponent(o.reference)}&g=11#${o.reference}`);
}

/**
 * Entrega con mensajero propio: avisa al cliente que el mensajero está a pocos minutos. No hay rastreo: lo marca el equipo.
 * Solo para pedidos ya despachados con mensajero; el estado queda guardado para que la página del pedido también lo muestre.
 */
export async function notifyArriving(fd: FormData): Promise<void> {
  await requireAdmin();
  const order = await getOrderById(Number(fd.get("id")));
  if (!order) back("No encontré ese pedido.");
  const o = order!;
  if (o.status !== "pagado" || o.fulfillment !== "despachado" || !isMessenger(o)) back(`${o.reference} no está en camino con mensajero: primero márcalo como salido.`);
  await setSkyStatus(o.id, COURIER_NEAR);
  revalidatePath(`/pedido/${o.reference}`);
  if (!o.buyerEmail) {
    revalidatePath("/admin/pedidos");
    back(`${o.reference} quedó como «está por llegar», pero no tiene correo del cliente: avísale por WhatsApp.`);
  }
  const fresh = (await getOrderById(o.id)) ?? o;
  const sent = await sendOrderEmail(fresh, "llegando", buyerArrivingEmail(fresh));
  revalidatePath("/admin/pedidos");
  if (!sent.ok) back(`No se pudo enviar el aviso de ${o.reference} a ${o.buyerEmail}: avísale por WhatsApp.`);
  redirect(`/admin/pedidos?ok=${encodeURIComponent(o.reference)}&g=13#${o.reference}`);
}

/**
 * Compra la guía del pedido en Skydropx con Interrapidísimo (se paga con los créditos de la cuenta) y guarda número,
 * etiqueta y costo. No despacha ni avisa al cliente: eso se hace después, cuando el paquete sale.
 */
export async function generateGuide(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(fd.get("id"));
  const order = Number.isInteger(id) && id > 0 ? await getOrderById(id) : null;
  if (!order) back("No encontré ese pedido.");
  const why = await buyGuide(order!, text(fd, "postal"));
  if (why) back(why);
  revalidatePath("/admin/pedidos");
  redirect(`/admin/pedidos?ok=${encodeURIComponent(order!.reference)}&g=1#${order!.reference}`);
}

/**
 * Agrega o corrige los datos de envío de un pedido creado a mano (WhatsApp o Instagram), para poder generar su guía después.
 * Los pedidos de la página ya traen la dirección que escribió el cliente al pagar: esos no se tocan aquí.
 */
export async function saveShipping(fd: FormData): Promise<void> {
  await requireAdmin();
  const order = await getOrderById(Number(fd.get("id")));
  if (!order) back("No encontré ese pedido.");
  const o = order!;
  if (!manualChannel(o.paymentMethod)) back("La dirección solo se cambia aquí en los pedidos de WhatsApp o Instagram.");
  if (o.skyShipmentId) back(`${o.reference} ya tiene una guía de Skydropx: cancélala primero para cambiar la dirección.`);

  const phone = text(fd, "phone").replace(/\D/g, "").replace(/^57(?=\d{10}$)/, "");
  if (!/^3\d{9}$/.test(phone)) back("Escribe el celular de quien recibe: 10 números y empieza por 3. La transportadora lo exige.");
  const ship = parseShipping(fd);
  if ("error" in ship) back(ship.error);
  else if (!(await saveOrderShipping(o.id, { phone, ...ship.data }))) back("No se guardaron los datos de envío. Recarga la página e inténtalo de nuevo.");

  revalidatePath("/admin/pedidos");
  revalidatePath(`/pedido/${o.reference}`);
  redirect(`/admin/pedidos?ok=${encodeURIComponent(o.reference)}&g=9#${o.reference}`);
}

/**
 * Copia a un pedido de WhatsApp o Instagram los datos de envío de otro pedido: el mismo cliente que vuelve a comprar, o varios
 * pares que van a la misma dirección. Copia el celular de quien recibe y la dirección completa; el cliente del pedido no cambia.
 */
export async function copyShipping(fd: FormData): Promise<void> {
  await requireAdmin();
  const order = await getOrderById(Number(fd.get("id")));
  if (!order) back("No encontré ese pedido.");
  const o = order!;
  if (!manualChannel(o.paymentMethod)) back("La dirección solo se cambia aquí en los pedidos de WhatsApp o Instagram.");
  if (o.skyShipmentId) back(`${o.reference} ya tiene una guía de Skydropx: cancélala primero para cambiar la dirección.`);

  const source = await getOrderById(Number(fd.get("from")));
  if (!source || source.id === o.id) back("Elige el pedido del que quieres copiar los datos de envío.");
  const s = source!;
  if (s.delivery === "recogida" || !s.shipAddress || !s.shipDepartment || !s.buyerCity) back(`${s.reference} no tiene una dirección de envío completa para copiar.`);

  // El celular de quien recibe: el del pedido copiado; si ese no sirve, se deja el que ya tenía este pedido.
  const phone = [s.buyerPhone, o.buyerPhone].map((p) => p.replace(/\D/g, "").replace(/^57(?=\d{10}$)/, "")).find((p) => /^3\d{9}$/.test(p));
  if (!phone) back(`${s.reference} no tiene un celular válido de quien recibe. Escribe los datos a mano en “Agregar los datos de envío”.`);
  const saved = await saveOrderShipping(o.id, { phone: phone!, department: s.shipDepartment, city: s.buyerCity, address: s.shipAddress, complement: s.shipComplement, document: s.shipDocument, notes: s.shipNotes, postal: s.shipPostal });
  if (!saved) back("No se copiaron los datos de envío. Recarga la página e inténtalo de nuevo.");

  revalidatePath("/admin/pedidos");
  revalidatePath(`/pedido/${o.reference}`);
  redirect(`/admin/pedidos?ok=${encodeURIComponent(o.reference)}&g=9&cp=${encodeURIComponent(s.reference)}#${o.reference}`);
}

/**
 * Compra de una vez las guías de los pedidos marcados en la lista que ya tienen todo (dirección, celular y código postal).
 * Van de a tres para no tardar de más; cada una se cotiza y se paga por separado, así que una que falle no frena a las otras.
 */
export async function generateSelectedGuides(fd: FormData): Promise<void> {
  await requireAdmin();
  const ids = [...new Set(fd.getAll("ids").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 300);
  if (ids.length === 0) back("Marca primero los pedidos a los que les quieres generar la guía.");
  const found = (await Promise.all(ids.map((id) => getOrderById(id)))).filter((o): o is CatalogOrder => Boolean(o));
  const ready = found.filter((o) => !guideBlock(o));
  if (ready.length === 0) back("Ninguno de los pedidos marcados está listo para la guía: ya la tienen, o les falta la dirección, el celular o el código postal.");

  const batch = ready.slice(0, MAX_BULK_GUIDES);
  const done: CatalogOrder[] = [];
  const fails: string[] = [];
  for (let i = 0; i < batch.length; i += 3) {
    const results = await Promise.all(
      batch.slice(i, i + 3).map(async (o) => ({ o, why: await buyGuide(o, o.shipPostal).catch((err) => `No se pudo generar la guía: ${err instanceof Error ? err.message : "error desconocido."}`) }))
    );
    for (const r of results) {
      if (r.why) fails.push(`${r.o.reference}: ${r.why}`);
      else done.push(r.o);
    }
  }
  console.log(`[pedidos] guías en tanda: ${done.length} generadas (${done.map((o) => o.reference).join(", ")}), ${fails.length} fallidas`);

  revalidatePath("/admin/pedidos");
  const left = ready.length - batch.length;
  redirect(`/admin/pedidos?gg=${done.length}${done.length ? `&gi=${done.map((o) => o.id).join(",")}` : ""}${fails.length ? `&ge=${encodeURIComponent(fails.join(" · ").slice(0, 1200))}` : ""}${left > 0 ? `&gr=${left}` : ""}`);
}

/** Motivo por el que un pedido no se puede eliminar todavía (vacío si se puede). */
function deleteBlock(o: CatalogOrder): string {
  if (owesSeller(o)) return "todavía le debes el pago al vendedor: márcalo como pagado primero";
  if (o.skyShipmentId && o.fulfillment !== "entregado") return "tiene una guía de Skydropx activa: cancélala primero";
  return "";
}

/** Elimina para siempre un pedido (y sus fotos de recepción). La confirmación se pide en el panel antes de llegar aquí. */
export async function deleteOrder(fd: FormData): Promise<void> {
  await requireAdmin();
  const order = await getOrderById(Number(fd.get("id")));
  if (!order) back("No encontré ese pedido (quizá ya lo eliminaste).");
  const o = order!;
  const why = deleteBlock(o);
  if (why) back(`No se eliminó ${o.reference}: ${why}.`);
  await deleteOrders([o.id]);
  console.log(`[pedidos] eliminado ${o.reference} (${o.status}, ${o.productName})`);
  revalidatePath("/admin/pedidos");
  redirect(`/admin/pedidos?del=1&ref=${encodeURIComponent(o.reference)}`);
}

/**
 * Elimina de una vez los pedidos marcados en la lista. Los que no se pueden borrar todavía (se le debe el pago al revendedor
 * o tienen una guía de Skydropx activa) se dejan como están y se avisa cuáles fueron.
 */
export async function deleteSelectedOrders(fd: FormData): Promise<void> {
  await requireAdmin();
  const ids = [...new Set(fd.getAll("ids").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 300);
  if (ids.length === 0) back("Marca primero los pedidos que quieres eliminar.");
  const found = (await Promise.all(ids.map((id) => getOrderById(id)))).filter((o): o is CatalogOrder => Boolean(o));
  const kept = found.filter((o) => deleteBlock(o));
  const gone = found.filter((o) => !deleteBlock(o));
  const n = await deleteOrders(gone.map((o) => o.id));
  console.log(`[pedidos] eliminados ${n} seleccionados: ${gone.map((o) => `${o.reference} (${o.status}, ${o.productName})`).join("; ")}`);
  revalidatePath("/admin/pedidos");
  redirect(`/admin/pedidos?del=${n}${kept.length ? `&nb=${encodeURIComponent(kept.map((o) => o.reference).join(", "))}` : ""}`);
}

/** Elimina de una vez todos los pedidos archivados (pagados, entregados y sin pagos pendientes a revendedores). */
export async function deleteArchivedOrders(): Promise<void> {
  await requireAdmin();
  const all = await listOrders();
  const ids = all.filter((o) => o.status === "pagado" && o.fulfillment === "entregado" && !deleteBlock(o)).map((o) => o.id);
  const n = await deleteOrders(ids);
  console.log(`[pedidos] eliminados ${n} pedidos archivados`);
  revalidatePath("/admin/pedidos");
  redirect(`/admin/pedidos?del=${n}`);
}

/**
 * Cancela la guía de un pedido en Skydropx y, solo si la aceptan, la borra del pedido para poder generar otra.
 * No se permite si la transportadora ya la recogió o el pedido ya se entregó.
 */
export async function cancelOrderGuide(fd: FormData): Promise<void> {
  await requireAdmin();
  const order = await getOrderById(Number(fd.get("id")));
  if (!order || !order.skyShipmentId || order.skyShipmentId === "pending") back("Ese pedido no tiene una guía por cancelar.");
  const o = order!;
  if (o.fulfillment === "entregado" || ["picked_up", "in_transit", "last_mile", "delivered"].includes(o.skyStatus)) back("Esa guía ya fue recogida por la transportadora: no se puede cancelar desde aquí.");
  try {
    await cancelGuide(o.skyShipmentId);
    await clearGuide(o.id);
  } catch (err) {
    console.error(`[skydropx] cancelación fallida ${o.reference}:`, err instanceof Error ? err.message : err);
    back(`No se pudo cancelar la guía: ${err instanceof Error ? err.message : "error desconocido."}`);
  }
  revalidatePath("/admin/pedidos");
  redirect(`/admin/pedidos?ok=${encodeURIComponent(o.reference)}&g=8#${o.reference}`);
}

/** Vuelve a pedirle a Skydropx el número de guía y la etiqueta de un envío que tardó en generarse. */
export async function refreshGuide(fd: FormData): Promise<void> {
  await requireAdmin();
  const order = await getOrderById(Number(fd.get("id")));
  if (!order || !order.skyShipmentId || order.skyShipmentId === "pending") back("Ese pedido no tiene una guía por actualizar.");
  const o = order!;
  try {
    const g = await getGuide(o.skyShipmentId);
    if (g.error) throw new Error(g.error);
    await saveGuide(o.id, { shipmentId: o.skyShipmentId, carrier: CARRIER_LABEL, tracking: g.tracking || o.tracking, labelUrl: g.labelUrl || o.labelUrl, cost: g.cost || o.shipCost, postal: o.shipPostal });
  } catch (err) {
    back(`No se pudo actualizar la guía: ${err instanceof Error ? err.message : "error desconocido."}`);
  }
  revalidatePath("/admin/pedidos");
  redirect(`/admin/pedidos?ok=${encodeURIComponent(o.reference)}&g=2#${o.reference}`);
}

/**
 * Cambia el paso de envío de un pedido pagado. Si el equipo lo pide (casilla "Avisar al cliente"), manda el correo
 * de despachado (con guía) o de entregado, una sola vez por cambio. Los errores vuelven al panel con un mensaje.
 */
export async function saveFulfillment(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(fd.get("id"));
  const step = text(fd, "step");
  if (!Number.isInteger(id) || id <= 0 || !isFulfillment(step)) redirect("/admin/pedidos?e=" + encodeURIComponent("Pedido o paso no válido."));

  const res = await updateFulfillment(id, {
    step: step as Fulfillment,
    carrier: text(fd, "carrier"),
    tracking: text(fd, "tracking"),
    note: text(fd, "note"),
  });
  if (!res.ok) redirect("/admin/pedidos?e=" + encodeURIComponent(res.error));

  let emailed = "";
  if (fd.get("notify") === "on") {
    const o = res.order;
    const notice: [OrderMailKind, { subject: string; body: string }] | null =
      o.fulfillment === "despachado" && (res.justShipped || res.shipmentChanged)
        ? ["despachado", buyerShippedEmail(o, await orderPhotoIds(o.id))]
        : o.fulfillment === "entregado" && res.justDelivered
          ? ["entregado", buyerDeliveredEmail(o)]
          : o.fulfillment === "hacia_verificacion" && res.before !== "hacia_verificacion"
            ? ["en_camino", buyerOnTheWayEmail(o)]
            : o.fulfillment === "preparando" && res.before !== "preparando"
              ? ["recibido", buyerReceivedEmail(o)]
              : null;
    if (notice) {
      const sent = await sendOrderEmail(o, notice[0], notice[1]);
      emailed = sent.ok ? "1" : "0";
      // El mismo aviso, como notificación en la app (si el comprador la tiene instalada).
      const pushStep: OrderPushStep = o.fulfillment === "despachado" ? "despachado" : o.fulfillment === "entregado" ? "entregado" : o.fulfillment === "hacia_verificacion" ? "en_camino" : "recibido";
      after(() => pushOrderStep(o, pushStep));
    }
  }

  revalidatePath("/admin/pedidos");
  revalidatePath(`/pedido/${res.order.reference}`);
  redirect(`/admin/pedidos?ok=${encodeURIComponent(res.order.reference)}${res.order.fulfillment === "entregado" ? "&g=5" : ""}${emailed ? `&m=${emailed}` : ""}`);
}

/** Marca como entregados los pedidos en camino que lleguen en `ids` (uno desde su fila, o varios marcados en la lista). */
async function deliver(fd: FormData, notify: boolean): Promise<void> {
  await requireAdmin();
  const ids = [...new Set(fd.getAll("ids").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 300);
  const found = (await Promise.all(ids.map((id) => getOrderById(id)))).filter((o): o is CatalogOrder => Boolean(o));
  const onTheWay = found.filter((o) => o.status === "pagado" && o.fulfillment === "despachado");
  if (onTheWay.length === 0) back("Ninguno de esos pedidos está en camino: quizá ya los marcaste como entregados.");

  const done: CatalogOrder[] = [];
  const fails: string[] = [];
  const unsent: string[] = [];
  let sent = 0;
  for (const before of onTheWay) {
    const res = await updateFulfillment(before.id, { step: "entregado", carrier: before.carrier, tracking: before.tracking, note: before.shipNote });
    if (!res.ok) {
      fails.push(`${before.reference}: ${res.error}`);
      continue;
    }
    const o = res.order;
    done.push(o);
    revalidatePath(`/pedido/${o.reference}`);
    if (notify && res.justDelivered) {
      if ((await sendOrderEmail(o, "entregado", buyerDeliveredEmail(o))).ok) sent += 1;
      else unsent.push(o.reference);
      after(() => pushOrderStep(o, "entregado"));
    }
  }
  console.log(`[pedidos] entregados desde la lista: ${done.map((o) => o.reference).join(", ")} (${sent} con correo)`);
  revalidatePath("/admin/pedidos");
  const sp = new URLSearchParams({ f: "despachado", de: String(done.length) });
  if (sent) sp.set("dm", String(sent));
  if (unsent.length) sp.set("dx", unsent.join(", "));
  if (fails.length) sp.set("e", fails.join(" · ").slice(0, 1200));
  redirect(`/admin/pedidos?${sp}`);
}

/** Entregados, con el correo al cliente que pide la reseña. */
export async function deliverAndNotify(fd: FormData): Promise<void> {
  await deliver(fd, true);
}

/** Entregados, sin avisarle nada al cliente. */
export async function deliverQuietly(fd: FormData): Promise<void> {
  await deliver(fd, false);
}

/**
 * El cliente va a pasar por su par al punto en vez de recibirlo en casa: el pedido queda como "recoge en el punto",
 * pasa a "listo para recoger" y le llega el correo con la dirección. Para pedidos que ya eran de recogida solo da el aviso.
 */
export async function readyForPickup(fd: FormData): Promise<void> {
  await requireAdmin();
  const order = await getOrderById(Number(fd.get("id")));
  if (!order) back("No encontré ese pedido.");
  const o = order!;
  if (o.status !== "pagado" || o.fulfillment === "despachado" || o.fulfillment === "entregado") back(`${o.reference} ya salió o ya se entregó: no se puede pasar a recogida.`);
  if (encargoOpen(o)) back(`${o.reference} es un encargo y el cliente todavía debe el restante: primero registra ese pago.`);
  if (o.skyShipmentId) back(`${o.reference} ya tiene una guía comprada: cancélala primero si el cliente va a recogerlo.`);
  if (o.delivery !== "recogida" && !(await setOrderPickup(o.id))) back(`No se pudo pasar ${o.reference} a recogida. Recarga la página.`);
  const next = new FormData();
  next.set("id", String(o.id));
  next.set("step", "despachado");
  next.set("carrier", "");
  next.set("tracking", "");
  next.set("note", o.shipNote);
  next.set("notify", "on");
  await saveFulfillment(next);
}

/**
 * Cambia el estado del pago al revendedor dueño del par (pendiente → en proceso → pagado). Si el equipo lo pide,
 * le avisa al revendedor (campana, celular y navegador) cuando pasa a "en proceso" o "pagado".
 */
export async function savePayoutStatus(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(fd.get("id"));
  const status = text(fd, "payout");
  if (!Number.isInteger(id) || id <= 0 || !isPayoutStatus(status)) back("Pedido o estado de pago no válido.");
  const res = await setPayoutStatus(id, status as PayoutStatus);
  if (!res) back("Ese pedido no tiene un vendedor al que pagarle.");
  const { order, changed } = res!;
  if (changed && fd.get("notify") === "on") after(() => notifySellerPayout(order, status as PayoutStatus));
  revalidatePath("/admin/pedidos");
  revalidatePath("/revendedores/pedidos");
  redirect(`/admin/pedidos?ok=${encodeURIComponent(order.reference)}&g=6#${order.reference}`);
}

/** Anota o corrige quién vendió el par (alguien de la comunidad, un vendedor con cuenta o la casa). No le avisa a nadie. */
export async function saveOrderSeller(fd: FormData): Promise<void> {
  await requireAdmin();
  const o = await getOrderById(Number(fd.get("id")));
  if (!o) back("No encontré ese pedido.");
  const s = await parseOrderSeller(fd, o!.amount);
  const why = "error" in s ? s.error : await assignOrderSeller(o!.id, s);
  if (why) back(why.includes(o!.reference) ? why : `${o!.reference}: ${why}`);
  await afterSellerSaved(o!.id, fd);
  revalidatePath("/admin/pedidos");
  revalidatePath("/revendedores/pedidos");
  redirect(`/admin/pedidos?ok=${encodeURIComponent(o!.reference)}&g=27#${o!.reference}`);
}

/**
 * Le confirma el pedido al revendedor dueño del par: le dice dónde dejar el par (punto de verificación de Bogotá) y las reglas.
 * Siempre le llega el aviso al panel y al celular; el correo es opcional. Se puede reenviar.
 */
export async function confirmSellerOrder(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id) || id <= 0) back("Pedido no válido.");
  const current = await getOrderById(id);
  if (!current || current.status !== "pagado") back("Solo se confirman pedidos pagados.");
  const order = await markSellerConfirmed(id);
  if (!order) back("Ese pedido no tiene un revendedor al que confirmarle.");
  const sent = await confirmOrderToSeller(order!, { email: fd.get("email") === "on" });
  revalidatePath("/admin/pedidos");
  revalidatePath("/revendedores/pedidos");
  const m = sent === "sent" ? "1" : sent === "skipped" ? "" : "0";
  redirect(`/admin/pedidos?ok=${encodeURIComponent(order!.reference)}&g=7${m ? `&m=${m}&s=1` : ""}#${order!.reference}`);
}
