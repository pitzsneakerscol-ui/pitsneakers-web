import "server-only";
import { randomBytes } from "node:crypto";
import type { Client } from "@libsql/client";
import assignmentsJson from "@/data/assignments.json";
import { getDb } from "@/lib/db";
import { mondayOf, pairState, type PairState, type StockCheckMode } from "@/lib/stock-check-shared";
import type { SellerAssignment } from "@/lib/sheet-source";
import type { Product } from "@/types/product";

const assignments = assignmentsJson as SellerAssignment[];
const SETTING = "stock_check";
/** Así marca seller-sync los pares que carga la plataforma: que se carguen solos no quiere decir que el vendedor los tenga. */
const AUTO_SOURCE = "Cargado por Pitsneakers";

const loose = (v: string) => v.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9@]+/g, "");
const norm = (v: string) => v.trim().toLowerCase().replace(",", ".");

/** Pares en stock que se le preguntan al vendedor (los ya comprados por la casa y los usados sin aprobar no cuentan). */
const ASKED = "i.status = 'stock' AND i.purchase_confirmed_at IS NULL AND NOT (i.condition = 'usado' AND i.review_status != 'aprobado')";

/* ---------- Interruptor ---------- */

export interface StockCheckSetting {
  mode: StockCheckMode;
  /** Cuándo se empezó a preguntar: antes de eso nadie estaba obligado a confirmar. */
  since: number;
}

async function readSetting(db: Client): Promise<StockCheckSetting> {
  const r = await db.execute({ sql: "SELECT value FROM app_settings WHERE key = ?", args: [SETTING] });
  try {
    const v = JSON.parse(String(r.rows[0]?.value ?? "")) as StockCheckSetting;
    if ((v.mode === "aviso" || v.mode === "activa") && Number.isFinite(v.since)) return { mode: v.mode, since: v.since };
  } catch {
    // Sin guardar todavía: apagado.
  }
  return { mode: "off", since: 0 };
}

export const getStockCheckSetting = async (): Promise<StockCheckSetting> => readSetting(await getDb());

export async function setStockCheckMode(mode: StockCheckMode, now: number): Promise<void> {
  const db = await getDb();
  const cur = await readSetting(db);
  const since = cur.mode === "off" ? now : cur.since;
  await db.execute({
    sql: "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    args: [SETTING, JSON.stringify({ mode, since }), now],
  });
}

/* ---------- Efecto en la página ---------- */

/** SKU -> tallas (normalizadas; "" = sin talla, "*" = todas). */
export interface StockChecks {
  consult: Map<string, Set<string>>;
  hidden: Map<string, Set<string>>;
}
export const EMPTY_CHECKS: StockChecks = { consult: new Map(), hidden: new Map() };

const RANK: Record<PairState, number> = { ok: 0, consult: 1, hidden: 2 };

async function computeChecks(db: Client, now: number, since: number): Promise<StockChecks> {
  const [users, checks, items, live] = await Promise.all([
    db.execute("SELECT id, username, email, display_name FROM users WHERE role != 'admin' AND suspended = 0 ORDER BY id"),
    db.execute("SELECT user_id, confirmed_at FROM stock_checks"),
    db.execute({ sql: "SELECT id, user_id, catalog_slug, size, created_at FROM items WHERE status = 'stock' AND source != ?", args: [AUTO_SOURCE] }),
    db.execute("SELECT id, seller_id FROM live_listings"),
  ]);
  const confirmed = new Map(checks.rows.map((r) => [Number(r.user_id), Number(r.confirmed_at)]));
  const byKey = new Map<string, number>();
  const known = new Set<number>();
  for (const u of users.rows) {
    known.add(Number(u.id));
    for (const k of [u.username, u.email, u.display_name]) {
      const key = loose(String(k ?? ""));
      if (key && !byKey.has(key)) byKey.set(key, Number(u.id));
    }
  }
  // Cargar un par a mano también es decir que lo tiene.
  const loadedById = new Map<number, number>();
  const loadedBySlug = new Map<string, number>();
  for (const i of items.rows) {
    const at = Number(i.created_at);
    loadedById.set(Number(i.id), at);
    const key = `${Number(i.user_id)}|${String(i.catalog_slug)}|${norm(String(i.size))}`;
    loadedBySlug.set(key, Math.max(at, loadedBySlug.get(key) ?? 0));
  }

  const states = new Map<string, Map<string, PairState>>();
  const note = (sku: string, size: string, userId: number, loadedAt: number) => {
    const s = pairState(Math.max(since, confirmed.get(userId) ?? 0, loadedAt), now);
    const sizes = states.get(sku) ?? new Map<string, PairState>();
    const prev = sizes.get(size);
    // Si dos vendedores tienen la misma talla del mismo par, basta con que uno la confirme.
    if (!prev || RANK[s] < RANK[prev]) sizes.set(size, s);
    states.set(sku, sizes);
  };
  for (const a of assignments) {
    const userId = byKey.get(loose(a.seller));
    if (userId === undefined) continue; // sin cuenta: no tiene cómo confirmar
    for (const size of a.sizes.length ? a.sizes : [""]) note(a.sku, norm(size), userId, loadedBySlug.get(`${userId}|${a.slug}|${norm(size)}`) ?? 0);
  }
  for (const l of live.rows) {
    const userId = Number(l.seller_id);
    if (known.has(userId)) note(String(l.id), "*", userId, loadedById.get(Number(String(l.id).replace("LIVE-", ""))) ?? 0);
  }

  const out: StockChecks = { consult: new Map(), hidden: new Map() };
  for (const [sku, sizes] of states) {
    for (const [size, s] of sizes) if (s !== "ok") out[s].set(sku, (out[s].get(sku) ?? new Set<string>()).add(size));
  }
  return out;
}

/** Los pares sin confirmar que ya cambian en la página. Vacío mientras no esté activa. */
export async function unconfirmedPairs(db: Client, now: number): Promise<StockChecks> {
  const { mode, since } = await readSetting(db);
  return mode === "activa" ? computeChecks(db, now, since) : EMPTY_CHECKS;
}

/** Quita las tallas escondidas y marca las que hay que consultar. */
export function applyStockChecks(products: Product[], checks: StockChecks): Product[] {
  if (checks.consult.size === 0 && checks.hidden.size === 0) return products;
  const has = (set: Set<string> | undefined, size: string) => Boolean(set && (set.has("*") || set.has(norm(size))));
  return products.flatMap((p) => {
    const hide = checks.hidden.get(p.id);
    const ask = checks.consult.get(p.id);
    if (!hide && !ask) return [p];
    if (p.sizes.length === 0) return has(hide, "") ? [] : [has(ask, "") ? { ...p, consult: [""] } : p];
    const sizes = p.sizes.filter((s) => !has(hide, s));
    if (sizes.length === 0) return [];
    const consult = sizes.filter((s) => has(ask, s));
    return [{ ...p, sizes, ...(consult.length ? { consult } : {}) }];
  });
}

/* ---------- Vendedores ---------- */

export interface StockCheckSeller {
  userId: number;
  name: string;
  email: string;
  whatsapp: string;
  pairs: number;
  token: string;
  confirmedAt: number;
  confirmedBy: string;
  askedWeek: string;
  remindedWeek: string;
  /** Pares que marcó como "ya no lo tengo" y siguen fuera de la página. */
  gone: number;
}

/** Los vendedores con pares en stock. A quien no tenga enlace todavía se le crea uno. */
export async function listStockCheckSellers(): Promise<StockCheckSeller[]> {
  const db = await getDb();
  const missing = await db.execute(
    `SELECT DISTINCT u.id AS id FROM users u JOIN items i ON i.user_id = u.id
     WHERE u.role != 'admin' AND u.suspended = 0 AND ${ASKED} AND NOT EXISTS (SELECT 1 FROM stock_checks c WHERE c.user_id = u.id)`,
  );
  if (missing.rows.length) {
    await db.batch(
      missing.rows.map((r) => ({ sql: "INSERT OR IGNORE INTO stock_checks (user_id, token) VALUES (?, ?)", args: [Number(r.id), randomBytes(24).toString("hex")] })),
      "write",
    );
  }
  const r = await db.execute(
    `SELECT u.id AS id, u.username AS username, u.display_name AS display_name, u.email AS email, u.whatsapp AS whatsapp,
            c.token AS token, c.confirmed_at AS confirmed_at, c.confirmed_by AS confirmed_by, c.asked_week AS asked_week, c.reminded_week AS reminded_week,
            SUM(CASE WHEN ${ASKED} THEN 1 ELSE 0 END) AS pairs,
            SUM(CASE WHEN i.status = 'reservado' AND i.gone_at IS NOT NULL THEN 1 ELSE 0 END) AS gone
     FROM users u JOIN stock_checks c ON c.user_id = u.id JOIN items i ON i.user_id = u.id
     WHERE u.role != 'admin' AND u.suspended = 0 GROUP BY u.id HAVING pairs > 0 ORDER BY pairs DESC, u.id`,
  );
  return r.rows.map((x) => ({
    userId: Number(x.id),
    name: String(x.display_name || x.username),
    email: String(x.email ?? ""),
    whatsapp: String(x.whatsapp ?? ""),
    pairs: Number(x.pairs),
    token: String(x.token),
    confirmedAt: Number(x.confirmed_at),
    confirmedBy: String(x.confirmed_by),
    askedWeek: String(x.asked_week),
    remindedWeek: String(x.reminded_week),
    gone: Number(x.gone),
  }));
}

export const confirmPath = (token: string) => `/revendedores/confirmar/${token}`;

export interface StockCheckPair {
  id: number;
  name: string;
  size: string;
  price: number;
  image: string;
}

export async function pairsToConfirm(userId: number): Promise<StockCheckPair[]> {
  const db = await getDb();
  const r = await db.execute({
    sql: `SELECT i.id, i.brand, i.name, i.colorway, i.size, i.expected_price, i.image_url FROM items i WHERE i.user_id = ? AND ${ASKED} ORDER BY i.brand, i.name, i.size, i.id`,
    args: [userId],
  });
  return r.rows.map((x) => {
    const brand = String(x.brand ?? "");
    const name = [x.name, x.colorway].map((v) => String(v ?? "")).filter(Boolean).join(" ");
    return {
      id: Number(x.id),
      name: brand && !name.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${name}` : name,
      size: String(x.size ?? ""),
      price: Number(x.expected_price),
      image: String(x.image_url ?? ""),
    };
  });
}

/** El vendedor dueño de un enlace de confirmación, o null si el enlace no sirve. */
export async function sellerByToken(token: string): Promise<{ userId: number; name: string; confirmedAt: number } | null> {
  if (!/^[a-f0-9]{48}$/.test(token)) return null;
  const db = await getDb();
  const r = await db.execute({
    sql: `SELECT u.id AS id, u.username AS username, u.display_name AS display_name, c.confirmed_at AS confirmed_at
          FROM stock_checks c JOIN users u ON u.id = c.user_id WHERE c.token = ? AND u.role != 'admin' AND u.suspended = 0`,
    args: [token],
  });
  const x = r.rows[0];
  return x ? { userId: Number(x.id), name: String(x.display_name || x.username), confirmedAt: Number(x.confirmed_at) } : null;
}

/** Aviso del panel del vendedor: su enlace, si ya se está preguntando y no ha confirmado esta semana. */
export async function pendingConfirmation(userId: number, now: number): Promise<string | null> {
  try {
    const db = await getDb();
    if ((await readSetting(db)).mode === "off") return null;
    const r = await db.execute({ sql: "SELECT token, confirmed_at FROM stock_checks WHERE user_id = ?", args: [userId] });
    const x = r.rows[0];
    if (!x || Number(x.confirmed_at) >= mondayOf(now)) return null;
    return (await pairsToConfirm(userId)).length ? confirmPath(String(x.token)) : null;
  } catch {
    return null;
  }
}

/**
 * Guarda la respuesta: los pares de `gone` pasan a reservados (salen de la página, no se borran) y los demás quedan confirmados hoy.
 * Devuelve cuántos salieron. Después hay que poner la web al día (syncSellerRemovals y markCatalogChanged).
 */
export async function confirmStock(userId: number, gone: number[], by: "vendedor" | "admin", now: number): Promise<number> {
  const db = await getDb();
  const token = randomBytes(24).toString("hex");
  const res = await db.batch(
    [
      ...gone.map((id) => ({ sql: `UPDATE items AS i SET status = 'reservado', gone_at = ? WHERE i.id = ? AND i.user_id = ? AND ${ASKED}`, args: [now, id, userId] })),
      {
        sql: "INSERT INTO stock_checks (user_id, token, confirmed_at, confirmed_by) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET confirmed_at = excluded.confirmed_at, confirmed_by = excluded.confirmed_by",
        args: [userId, token, now, by],
      },
    ],
    "write",
  );
  return res.slice(0, gone.length).reduce((n, r) => n + r.rowsAffected, 0);
}
