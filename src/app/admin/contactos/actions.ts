"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { contactsFromCsv, deleteContact, importContacts, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, setContactUnsubscribed } from "@/lib/contacts";
import type { ActionState } from "@/lib/reseller-shared";
import { redirect } from "next/navigation";
import { importOrderContacts, importShippingContacts, type ShippingImport } from "@/lib/order-contacts";
import { isSkydropxConfigured } from "@/lib/skydropx";

/** Carga un CSV de contactos (el que prepara Claude desde el Excel viejo, o uno exportado de Resend con la columna unsubscribed). */
export async function importContactsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();

  const file = fd.get("file");
  const pasted = String(fd.get("text") ?? "");
  let text = pasted;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_IMPORT_BYTES) return { error: "El archivo es muy grande (máximo 1,5 MB). Divídelo en partes." };
    text = await file.text();
  }
  if (!text.trim()) return { error: "Sube un archivo CSV o pega su contenido." };
  if (text.length > MAX_IMPORT_BYTES) return { error: "El contenido es muy grande (máximo 1,5 MB). Divídelo en partes." };

  const { contacts, skipped, error } = contactsFromCsv(text);
  if (error) return { error };
  if (contacts.length === 0) return { error: `Ninguna fila tenía un correo válido (${skipped.length} descartadas).` };
  if (contacts.length > MAX_IMPORT_ROWS) return { error: `Máximo ${MAX_IMPORT_ROWS} contactos por carga (el archivo trae ${contacts.length}). Divídelo en partes.` };

  const source = String(fd.get("source") ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || "Importación";
  const r = await importContacts(contacts, source);
  revalidatePath("/admin/contactos");
  const parts = [`${r.added} contacto${r.added === 1 ? "" : "s"} nuevo${r.added === 1 ? "" : "s"}`];
  if (r.updated) parts.push(`${r.updated} ya estaban (se completaron los datos que faltaban)`);
  if (r.unsubscribed) parts.push(`${r.unsubscribed} marcado${r.unsubscribed === 1 ? "" : "s"} como baja`);
  if (skipped.length) parts.push(`${skipped.length} fila${skipped.length === 1 ? "" : "s"} sin correo válido`);
  return { ok: true, message: `Listo: ${parts.join(", ")}.` };
}

/** Dar de baja (no recibe más correos y no sale en la exportación), reactivar o borrar un contacto. */
export async function contactAction(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(fd.get("id"));
  const action = String(fd.get("action") ?? "");
  if (!Number.isInteger(id) || id <= 0) return;
  if (action === "baja") await setContactUnsubscribed(id, true);
  else if (action === "reactivar") await setContactUnsubscribed(id, false);
  else if (action === "borrar") await deleteContact(id);
  else return;
  revalidatePath("/admin/contactos");
}

/** Pasa a Contactos los correos de los pedidos pagados. Los nuevos entran solos; este botón sirve para ponerse al día. */
export async function importOrdersToContacts(): Promise<void> {
  await requireAdmin();
  const r = await importOrderContacts();
  revalidatePath("/admin/contactos");
  const msg = `${r.added} nuevo${r.added === 1 ? "" : "s"} desde los pedidos, ${r.updated} ya estaban${r.invalid ? `, ${r.invalid} con correo no válido` : ""}.`;
  redirect(`/admin/contactos?ok=${encodeURIComponent(msg)}`);
}

/** Pasa a Contactos a los clientes de los envíos hechos con Skydropx. */
export async function importShipmentsToContacts(fd: FormData): Promise<void> {
  await requireAdmin();
  const back = (msg: string, next = 0) => redirect(`/admin/contactos?ok=${encodeURIComponent(msg)}${next ? `&desde=${next}` : ""}`);
  if (!isSkydropxConfigured()) return back("Skydropx no está conectado.");
  let r: ShippingImport;
  try {
    r = await importShippingContacts(Math.max(1, Math.trunc(Number(fd.get("desde"))) || 1));
  } catch (e) {
    return back(`No se pudo leer Skydropx: ${e instanceof Error ? e.message : "intenta de nuevo"}`);
  }
  revalidatePath("/admin/contactos");
  const parts = [`${r.shipments} envíos leídos`, `${r.people} clientes con correo`, `${r.added} nuevos`, `${r.updated} ya estaban`];
  if (r.noEmail) parts.push(`${r.noEmail} envíos sin correo válido`);
  if (r.excluded.length) parts.push(`no se agregaron por no ser de clientes: ${r.excluded.slice(0, 8).join(", ")}${r.excluded.length > 8 ? ` y ${r.excluded.length - 8} más` : ""}`);
  back(`Skydropx: ${parts.join(" · ")}.${r.next ? " Faltan envíos por leer: pulsa otra vez el botón." : ""}`, r.next);
}
