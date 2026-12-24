"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { connectSheet, disconnectSheet, syncSalesSheet } from "@/lib/sales-sheet";

const home = "/admin/pedidos/hoja";

/** Guarda el enlace del programa de la hoja de ventas, después de comprobar que la hoja responde. */
export async function saveSheetLink(fd: FormData): Promise<void> {
  await requireAdmin();
  const url = String(fd.get("url") ?? "").trim();
  const r = await connectSheet(url);
  if (!r.ok) redirect(`${home}?e=${encodeURIComponent(r.error)}`);
  revalidatePath(home);
  redirect(`${home}?ok=1&h=${encodeURIComponent(r.name)}`);
}

/** Manda ya las ventas pendientes (lo mismo que pasa solo con cada venta). */
export async function sendPendingSales(): Promise<void> {
  await requireAdmin();
  const r = await syncSalesSheet();
  revalidatePath(home);
  redirect(r.error ? `${home}?e=${encodeURIComponent(r.error)}` : `${home}?ok=2&n=${r.sent}`);
}

/** Deja de mandar ventas a la hoja. No borra nada de la hoja. */
export async function unlinkSheet(): Promise<void> {
  await requireAdmin();
  await disconnectSheet();
  revalidatePath(home);
  redirect(`${home}?ok=3`);
}
