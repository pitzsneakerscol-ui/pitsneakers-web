"use server";

import { redirect } from "next/navigation";
import { clientIp, rateLimitHit } from "@/lib/auth";
import { getOrderByRef } from "@/lib/catalog-orders";
import { balanceReference, encargoBalance } from "@/lib/encargo-shared";
import { processingFee } from "@/lib/fees";
import { buildCheckoutUrl, isWompiConfigured } from "@/lib/wompi";

/** Manda al cliente a pagar en Wompi el restante de su encargo. El monto sale siempre de la base de datos, nunca del navegador. */
export async function payBalance(fd: FormData): Promise<void> {
  const reference = String(fd.get("ref") ?? "").trim().toUpperCase();
  if (!/^PITS-[A-Z0-9]{7}$/.test(reference)) redirect("/");
  const page = `/pedido/${reference}`;
  const order = await getOrderByRef(reference);
  const balance = order && order.status === "pagado" && order.encStep === "colombia" ? encargoBalance(order) : 0;
  if (!order || balance <= 0) redirect(page);
  if (!isWompiConfigured() || !(await rateLimitHit(`restante:${await clientIp()}`, 12, 60 * 60 * 1000))) redirect(`${page}?pago=error`);
  redirect(
    buildCheckoutUrl({
      reference: balanceReference(reference, Date.now()),
      amountCop: balance + processingFee(balance),
      email: order.buyerEmail,
      name: order.buyerName,
      phone: order.buyerPhone.replace(/\D/g, "").slice(-10),
      returnPath: `${page}?pago=listo`,
    }),
  );
}
