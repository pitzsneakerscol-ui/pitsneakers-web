"use server";

import { redirect } from "next/navigation";
import { applyConfirmation } from "@/lib/stock-check-apply";
import { confirmPath, sellerByToken } from "@/lib/stock-check";

/** El vendedor responde desde su enlace: lo que marcó ya no lo tiene; lo demás sigue disponible. */
export async function answerStockCheck(fd: FormData): Promise<void> {
  const token = String(fd.get("token") ?? "");
  const seller = await sellerByToken(token);
  if (!seller) redirect("/revendedores/confirmar/vencido");
  const gone = [...new Set(fd.getAll("gone").map(Number))].filter((n) => Number.isInteger(n) && n > 0).slice(0, 1000);
  const n = await applyConfirmation(seller.userId, gone, "vendedor");
  redirect(`${confirmPath(token)}?listo=${n}`);
}
