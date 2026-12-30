"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { linkShipment } from "@/lib/sky-match";

/** Une una guía de Skydropx a su pedido y lo pone al día (con el correo al cliente que corresponda). */
export async function linkGuide(fd: FormData): Promise<void> {
  await requireAdmin();
  const res = await linkShipment(Number(fd.get("id")), String(fd.get("shipment") ?? "")).catch((e) => ({ error: e instanceof Error ? e.message : "Skydropx no respondió." }));
  if ("error" in res) redirect(`/admin/pedidos/skydropx?e=${encodeURIComponent(res.error)}`);
  revalidatePath("/admin/pedidos");
  revalidatePath(`/pedido/${res.order.reference}`);
  redirect(`/admin/pedidos/skydropx?ok=${encodeURIComponent(res.order.reference)}`);
}
