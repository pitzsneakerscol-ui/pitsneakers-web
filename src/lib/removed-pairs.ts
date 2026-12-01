import "server-only";
import assignmentsJson from "@/data/assignments.json";
import { getDb } from "@/lib/db";
import type { SellerAssignment } from "@/lib/sheet-source";

/**
 * Pares del catálogo del archivo que su revendedor borró de su inventario. Sin este registro el par se le volvía a cargar solo
 * al abrir el panel (el catálogo todavía lo trae a su nombre) y la web lo seguía mostrando.
 * Cada fila es una unidad retirada de un par y talla; se limpia sola cuando el catálogo deja de traer ese par a su nombre.
 */
const assignedSlugs = new Set((assignmentsJson as SellerAssignment[]).map((a) => a.slug));

export const removedSize = (v: string) => v.trim().toLowerCase().replace(",", ".");

/** Anota que el revendedor retiró una unidad de ese par. Solo cuenta si el catálogo del archivo publica ese par. */
export async function recordRemoved(userId: number, slug: string, size: string): Promise<void> {
  if (!slug || !assignedSlugs.has(slug)) return;
  const db = await getDb();
  await db.execute({ sql: "INSERT INTO removed_pairs (user_id, slug, size, created_at) VALUES (?, ?, ?, ?)", args: [userId, slug, removedSize(size), Date.now()] });
}

/** Unidades retiradas por un revendedor: "slug|talla" -> cantidad. */
export async function removedByUser(userId: number): Promise<Map<string, number>> {
  const db = await getDb();
  const res = await db.execute({ sql: "SELECT slug, size, COUNT(*) AS n FROM removed_pairs WHERE user_id = ? GROUP BY slug, size", args: [userId] });
  return new Map(res.rows.map((r) => [`${String(r.slug)}|${String(r.size)}`, Number(r.n)]));
}

/** Unidades retiradas por todos: "usuario|slug|talla" -> cantidad. */
export async function removedAll(): Promise<Map<string, number>> {
  const db = await getDb();
  const res = await db.execute("SELECT user_id, slug, size, COUNT(*) AS n FROM removed_pairs GROUP BY user_id, slug, size");
  return new Map(res.rows.map((r) => [`${Number(r.user_id)}|${String(r.slug)}|${String(r.size)}`, Number(r.n)]));
}

/** Borra los retiros de pares que el catálogo ya no trae a nombre de este revendedor (`keep` = sus "slug|talla" vigentes). */
export async function pruneRemoved(userId: number, keep: Set<string>): Promise<void> {
  const db = await getDb();
  const res = await db.execute({ sql: "SELECT id, slug, size FROM removed_pairs WHERE user_id = ?", args: [userId] });
  const stale = res.rows.filter((r) => !keep.has(`${String(r.slug)}|${String(r.size)}`)).map((r) => Number(r.id));
  if (stale.length === 0) return;
  await db.execute({ sql: `DELETE FROM removed_pairs WHERE id IN (${stale.map(() => "?").join(",")})`, args: stale });
}
