"use server";

import { revalidatePath } from "next/cache";
import { rateLimitHit } from "@/lib/auth";
import { validatePayout } from "@/lib/payout-shared";
import { savePayData } from "@/lib/pay-link";
import type { ActionState } from "@/lib/reseller-shared";

/** Quien vendió deja a dónde consignarle, desde su enlace (sin iniciar sesión). */
export async function savePayFromLink(token: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  if (!(await rateLimitHit(`cobro:${token.slice(0, 40)}`, 10, 60 * 60 * 1000))) return { error: "Hiciste muchos intentos seguidos. Espera un rato." };
  const text = (key: string, max: number) => String(fd.get(key) ?? "").slice(0, max);
  const res = validatePayout({ method: text("method", 20), bank: text("bank", 60), accountType: text("accountType", 20), accountNumber: text("accountNumber", 40), holder: text("holder", 120), document: text("document", 30) });
  if ("error" in res) return { error: res.error };
  const why = await savePayData(token, res.data);
  if (why) return { error: why };
  revalidatePath(`/cobro/${token}`);
  revalidatePath("/admin/pedidos");
  return { ok: true, message: "¡Listo! Guardamos tus datos de pago." };
}
