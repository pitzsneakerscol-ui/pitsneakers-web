"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { addOrderPhoto, getOrderById, moveEncargo, orderPhotoIds, payEncargoBalance, photoRoom, saveVerification, type CatalogOrder, type PhotoStage } from "@/lib/catalog-orders";
import { ENCARGO_STEPS, encargoBalance, encargoOpen, type EncargoStep } from "@/lib/encargo-shared";
import { buyerEncargoEmail } from "@/lib/order-emails";
import { sendOrderEmail, type OrderMailKind } from "@/lib/order-mail-log";
import { pushEncargoStep } from "@/lib/push-events";
import { syncSalesSheet } from "@/lib/sales-sheet";
import { MAX_PHOTO_BYTES, isVerified, parseChecks } from "@/lib/verification-shared";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

const fail = (e: string): never => redirect(`/admin/pedidos?e=${encodeURIComponent(e)}`);

/** Las fotos de cada paso: Estados Unidos se guardan aparte de las de Colombia. */
const stageOf = (step: EncargoStep): PhotoStage => (step === "usa" ? "usa" : "");
const hasPhotos = (step: EncargoStep) => step === "usa" || step === "colombia";

async function encargoFrom(fd: FormData): Promise<CatalogOrder> {
  const o = await getOrderById(Number(fd.get("id")));
  if (!o || !o.encStep) fail("No encontré ese encargo.");
  return o!;
}

/** Valida las fotos del formulario antes de cambiar nada del encargo. */
async function readPhotos(fd: FormData, o: CatalogOrder, stage: PhotoStage): Promise<File[]> {
  const files = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > (await photoRoom(o.id, stage))) fail("Ya hay el máximo de fotos en ese paso. Borra alguna para subir otras.");
  for (const f of files) {
    if (!PHOTO_TYPES.includes(f.type)) fail("Las fotos deben ser JPG, PNG o WebP.");
    if (f.size > MAX_PHOTO_BYTES) fail("Una foto pesa demasiado. Prueba con otra o súbela de nuevo.");
  }
  return files;
}

/** Le manda al cliente el correo del paso (con sus fotos). Devuelve "1" si salió, "0" si falló, "sin" si no tiene correo. */
async function notify(o: CatalogOrder, step: EncargoStep): Promise<string> {
  after(() => pushEncargoStep(o, step));
  if (!o.buyerEmail) return "sin";
  const photos = hasPhotos(step) ? await orderPhotoIds(o.id, stageOf(step)) : [];
  const sent = await sendOrderEmail(o, `encargo_${step}` as OrderMailKind, buyerEncargoEmail(o, step, photos));
  return sent.ok ? "1" : "0";
}

function done(o: CatalogOrder, g: string, mail = ""): never {
  revalidatePath("/admin", "layout");
  revalidatePath(`/pedido/${o.reference}`);
  redirect(`/admin/pedidos?ok=${encodeURIComponent(o.reference)}&g=${g}${mail ? `&m=${mail}` : ""}#${o.reference}`);
}

/**
 * Pasa el encargo al paso siguiente: llegó a Estados Unidos (con fotos), salió para Colombia y va por la aduana, o llegó a Colombia
 * (con fotos y la verificación). Al cliente le llega el correo del paso; el de Colombia le cobra el restante.
 */
export async function advanceEncargo(fd: FormData): Promise<void> {
  const admin = await requireAdmin();
  const o = await encargoFrom(fd);
  const to = String(fd.get("to") ?? "");
  const from = o.encStep as EncargoStep;
  if (to !== "usa" && to !== "aduana" && to !== "colombia") fail("Paso no válido.");
  const next = to as "usa" | "aduana" | "colombia";
  if (ENCARGO_STEPS.indexOf(next) !== ENCARGO_STEPS.indexOf(from) + 1) fail(`${o.reference} ya no está en ese paso. Recarga la página.`);

  const stage = stageOf(next);
  const files = hasPhotos(next) ? await readPhotos(fd, o, stage) : [];
  if (hasPhotos(next) && files.length === 0 && (await orderPhotoIds(o.id, stage)).length === 0) fail(`Sube al menos una foto de ${o.reference}: es lo que ve el cliente en este paso.`);
  const checks = parseChecks(fd.getAll("check").map(String).join(","));
  if (next === "colombia" && !isVerified(checks)) fail(`Para seguir con ${o.reference} tienen que quedar marcados autenticidad, estado y talla.`);

  let moved = await moveEncargo(o.id, from, next);
  if (!moved) fail(`${o.reference} ya no está en ese paso. Recarga la página.`);
  for (const f of files) await addOrderPhoto(o.id, f.type, new Uint8Array(await f.arrayBuffer()), stage);
  if (next === "colombia") {
    await saveVerification(o.id, { checks, by: admin.displayName || admin.username, note: o.verifNote });
    // Pagado completo desde el comienzo: no hay restante que cobrar y pasa directo al despacho.
    if (encargoBalance(moved!) === 0) await payEncargoBalance(o.id, "Pagado al pedirlo");
    after(() => syncSalesSheet().catch(() => undefined));
  }
  moved = (await getOrderById(o.id)) ?? moved;
  const mail = fd.get("notify") === "on" ? await notify(moved!, next) : "";
  done(moved!, next === "usa" ? "21" : next === "aduana" ? "22" : "23", mail);
}

/** Agrega fotos al paso en que va el encargo (Estados Unidos o Colombia) y, si se pide, le manda al cliente el correo otra vez con todas. */
export async function addEncargoPhotos(fd: FormData): Promise<void> {
  await requireAdmin();
  const o = await encargoFrom(fd);
  const step = o.encStep as EncargoStep;
  if (!hasPhotos(step)) fail(`${o.reference} no está en un paso con fotos.`);
  const files = await readPhotos(fd, o, stageOf(step));
  const send = fd.get("notify") === "on";
  if (files.length === 0 && !send) fail("Elige al menos una foto.");
  for (const f of files) await addOrderPhoto(o.id, f.type, new Uint8Array(await f.arrayBuffer()), stageOf(step));
  done(o, "24", send ? await notify(o, step) : "");
}

/** El cliente pagó el restante por fuera de la página (transferencia, efectivo…): el encargo queda pagado y pasa al despacho. */
export async function registerEncargoBalance(fd: FormData): Promise<void> {
  await requireAdmin();
  const o = await encargoFrom(fd);
  if (!encargoOpen(o) || o.encStep !== "colombia") fail(`${o.reference} no está esperando el pago del restante.`);
  const method = String(fd.get("method") ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || "Transferencia";
  const paid = await payEncargoBalance(o.id, method);
  if (!paid) fail(`El restante de ${o.reference} ya estaba registrado. Recarga la página.`);
  after(() => syncSalesSheet().catch(() => undefined));
  done(paid!, "25", fd.get("notify") === "on" ? await notify(paid!, "pagado") : "");
}

/** Devuelve el encargo un paso, por si se marcó por error. No le avisa nada al cliente. Un restante ya pagado no se devuelve aquí. */
export async function undoEncargoStep(fd: FormData): Promise<void> {
  await requireAdmin();
  const o = await encargoFrom(fd);
  const i = ENCARGO_STEPS.indexOf(o.encStep as EncargoStep);
  if (!encargoOpen(o) || i <= 0) fail(`${o.reference} no se puede devolver un paso.`);
  const back = await moveEncargo(o.id, o.encStep as EncargoStep, ENCARGO_STEPS[i - 1] as "pedido" | "usa" | "aduana");
  if (!back) fail(`${o.reference} ya no está en ese paso. Recarga la página.`);
  if (o.encStep === "colombia") await saveVerification(o.id, { checks: [], by: "", note: o.verifNote });
  done(back!, "26");
}
