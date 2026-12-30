import "server-only";
import { revalidatePath } from "next/cache";
import { markCatalogChanged } from "@/lib/catalog-live";
import { syncSellerRemovals } from "@/lib/catalog-sync";
import { confirmStock } from "@/lib/stock-check";

/** Guarda la respuesta de un vendedor y deja la página al día en el momento. Devuelve cuántos pares salieron. */
export async function applyConfirmation(userId: number, gone: number[], by: "vendedor" | "admin"): Promise<number> {
  const now = Date.now();
  const n = await confirmStock(userId, gone, by, now);
  if (n > 0) await syncSellerRemovals(userId, now);
  await markCatalogChanged();
  revalidatePath("/", "layout");
  return n;
}
