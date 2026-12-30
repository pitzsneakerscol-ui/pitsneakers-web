"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { markCatalogChanged } from "@/lib/catalog-live";
import { applyConfirmation } from "@/lib/stock-check-apply";
import { setStockCheckMode } from "@/lib/stock-check";
import type { StockCheckMode } from "@/lib/stock-check-shared";

const home = "/admin/disponibilidad";

async function change(mode: StockCheckMode): Promise<never> {
  await requireAdmin();
  await setStockCheckMode(mode, Date.now());
  await markCatalogChanged();
  revalidatePath("/", "layout");
  redirect(`${home}?m=${mode}`);
}

export async function turnOff(): Promise<void> {
  await change("off");
}
export async function onlyAsk(): Promise<void> {
  await change("aviso");
}
export async function enforce(): Promise<void> {
  await change("activa");
}

/** El dueño ya habló con el vendedor (o los pares son suyos): los da por disponibles esta semana. */
export async function confirmFor(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id) || id <= 0) redirect(home);
  await applyConfirmation(id, [], "admin");
  redirect(`${home}?c=${id}`);
}
