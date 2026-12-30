"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getOrderById } from "@/lib/catalog-orders";
import { sendPayRequest } from "@/lib/pay-link";

const WHY = { "no-email": "no tenemos un correo válido del vendedor", off: "el envío de correos está apagado", fail: "falló el envío" } as const;

/** Le manda por correo a quien vendió el enlace para dejar dónde consignarle. */
export async function askPayData(fd: FormData): Promise<void> {
  await requireAdmin();
  const o = await getOrderById(Number(fd.get("id")));
  if (!o) redirect(`/admin/pedidos?e=${encodeURIComponent("No encontré ese pedido.")}`);
  const sent = await sendPayRequest(o, String(fd.get("ownerEmail") ?? "").slice(0, 120));
  const q = sent === "sent" ? `ok=${encodeURIComponent(o.reference)}&g=28` : `e=${encodeURIComponent(`${o.reference}: no salió el correo, ${WHY[sent]}. Copia el enlace y mándaselo.`)}&ok=${encodeURIComponent(o.reference)}&g=6`;
  redirect(`/admin/pedidos?${q}#${o.reference}`);
}
