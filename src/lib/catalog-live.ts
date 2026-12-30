import "server-only";
import { cache } from "react";
import type { Client } from "@libsql/client";
import { getDb, getReadDb } from "@/lib/db";
import { EMPTY_CHECKS, unconfirmedPairs, type StockChecks } from "@/lib/stock-check";
import type { Product } from "@/types/product";

/**
 * Lo que "Actualizar catálogo" dejó guardado: pares del stock de los revendedores que se suman al catálogo del archivo
 * y SKU del archivo que se ocultan. Si la base no responde, el catálogo sigue funcionando solo con el archivo.
 */
export interface LiveOverlay {
  live: Product[];
  hidden: Set<string>;
  /** Tallas ocultas de un par que sigue publicado con las demás (SKU -> tallas, ya normalizadas). */
  hiddenSizes: Map<string, Set<string>>;
  /** Ajustes manuales del admin por SKU (precio, precio anterior, oculto). */
  overrides: Map<string, PriceOverride>;
  /** Variantes agregadas a mano a una silueta (otra talla a otro precio). */
  extras: Product[];
  /** Destacados elegidos por el admin: las siluetas fijadas (la más reciente primero) y las que quedan fuera. */
  featured: { pinned: string[]; out: Set<string> };
  /** Precio de Black Friday que puso cada revendedor, por SKU. */
  bf: Map<string, number>;
  /** Pares del archivo a los que su revendedor les cargó una unidad: SKU -> cuándo la cargó (su fecha en el calendario de llegadas). */
  arrivals: Map<string, number>;
  /** Pares que su revendedor no ha confirmado: cuáles se consultan antes de vender y cuáles se esconden. */
  checks: StockChecks;
}

export interface PriceOverride {
  price: number;
  /** 0 = sin precio anterior (no es promo). */
  priceBefore: number;
  hidden: boolean;
  /** Tallas fijadas a mano; null = las que traiga el par. */
  sizes: string[] | null;
}

// El layout lee esto en cada página: se guarda en memoria para no releer todo el catálogo en vivo en cada visita.
const TTL_MS = 60_000;
interface Memo {
  at: number;
  value: LiveOverlay;
  /** Marca del catálogo con la que se leyó (ver VERSION_KEY). */
  version: string | null;
  pending?: { version: string | null; promise: Promise<LiveOverlay> };
}
const memo = globalThis as unknown as { __liveOverlay?: Memo };

function parseSizes(v: unknown): string[] | null {
  if (v === null || v === undefined || v === "") return null;
  try {
    const a = JSON.parse(String(v));
    return Array.isArray(a) ? a.map(String) : null;
  } catch {
    return null;
  }
}

/** Tallas en minúscula y con punto decimal, para compararlas sin importar cómo se escribieron. */
export const normSizeKey = (v: string) => v.trim().toLowerCase().replace(",", ".");

const EMPTY = (): LiveOverlay => ({ live: [], hidden: new Set<string>(), hiddenSizes: new Map(), overrides: new Map(), extras: [], featured: { pinned: [], out: new Set() }, bf: new Map(), arrivals: new Map(), checks: EMPTY_CHECKS });

async function query(db: Client): Promise<LiveOverlay> {
  const [live, hidden, overrides, extras, featured, bf, arrivals, checks] = await Promise.all([
    db.execute("SELECT payload FROM live_listings ORDER BY updated_at DESC, id"),
    db.execute("SELECT sku, sizes FROM catalog_hidden"),
    db.execute("SELECT sku, price, price_before, hidden, sizes FROM catalog_overrides"),
    db.execute("SELECT payload FROM catalog_extras ORDER BY created_at, id"),
    db.execute("SELECT slug, pinned FROM catalog_featured ORDER BY updated_at DESC"),
    db.execute("SELECT sku, price FROM bf_prices WHERE status = 'aprobado'"),
    db.execute("SELECT id, arrived_at FROM catalog_arrivals WHERE id NOT LIKE 'LIVE-%'"),
    unconfirmedPairs(db, Date.now()),
  ]);
  return {
    checks,
    live: live.rows.map((r) => JSON.parse(String(r.payload)) as Product),
    // Una fila sin tallas oculta el par completo; con tallas, solo esas.
    hidden: new Set(hidden.rows.filter((r) => !parseSizes(r.sizes)?.length).map((r) => String(r.sku))),
    hiddenSizes: new Map(
      hidden.rows.flatMap((r) => {
        const sizes = parseSizes(r.sizes);
        return sizes?.length ? [[String(r.sku), new Set(sizes.map(normSizeKey))] as [string, Set<string>]] : [];
      }),
    ),
    extras: extras.rows.map((r) => JSON.parse(String(r.payload)) as Product),
    featured: {
      pinned: featured.rows.filter((r) => Number(r.pinned) === 1).map((r) => String(r.slug)),
      out: new Set(featured.rows.filter((r) => Number(r.pinned) !== 1).map((r) => String(r.slug))),
    },
    bf: new Map(bf.rows.map((r) => [String(r.sku), Number(r.price)])),
    arrivals: new Map(arrivals.rows.map((r) => [String(r.id), Number(r.arrived_at)])),
    overrides: new Map(
      overrides.rows.map((r) => [String(r.sku), { price: Number(r.price), priceBefore: Number(r.price_before), hidden: Number(r.hidden) === 1, sizes: parseSizes(r.sizes) }]),
    ),
  };
}

async function fetchOverlay(): Promise<LiveOverlay> {
  try {
    return await query(getReadDb());
  } catch {
    // Base nueva o sin tablas todavía: se prepara el esquema una vez y se reintenta.
    return query(await getDb());
  }
}

/**
 * Marca del catálogo: cambia con cada ajuste (precio, tallas, pares publicados o quitados). La tienda corre en varios servidores y
 * cada uno tiene su propia memoria; comparando la marca saben que otro servidor cambió algo, sin releer todo en cada visita.
 */
const VERSION_KEY = "catalog_version";

/** null = no se pudo leer (base caída o sin preparar): se sigue con lo que haya en memoria. */
async function readVersion(): Promise<string | null> {
  try {
    const r = await getReadDb().execute({ sql: "SELECT value FROM app_settings WHERE key = ?", args: [VERSION_KEY] });
    return String(r.rows[0]?.value ?? "");
  } catch {
    return null;
  }
}

/** Avisa que el catálogo cambió. Va después de guardar el cambio y antes de rehacer las páginas (revalidatePath). */
export async function markCatalogChanged(): Promise<void> {
  memo.__liveOverlay = undefined;
  try {
    const db = await getDb();
    await db.execute({
      sql: "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      args: [VERSION_KEY, crypto.randomUUID(), Date.now()],
    });
  } catch (e) {
    // El cambio ya quedó guardado: los demás servidores lo ven cuando venza su memoria.
    console.error("[catalogo] no se pudo avisar el cambio a los demás servidores:", e);
  }
}

/** Lee el catálogo en vivo y lo deja en memoria. La marca se lee antes que los datos: si algo cambia en medio, se vuelve a leer. */
function refresh(version: string | null): Promise<LiveOverlay> {
  const hit = memo.__liveOverlay;
  if (hit?.pending && hit.pending.version === version) return hit.pending.promise;
  const promise = fetchOverlay()
    .then((value) => {
      memo.__liveOverlay = { at: Date.now(), value, version };
      return value;
    })
    .catch((e) => {
      console.error("[catalogo] no se pudo leer el catálogo en vivo:", e);
      if (memo.__liveOverlay?.pending?.promise === promise) memo.__liveOverlay = hit && { ...hit, pending: undefined };
      // Si había una lectura anterior, se sigue mostrando esa en vez de vaciar el catálogo.
      return hit?.value ?? EMPTY();
    });
  memo.__liveOverlay = { at: hit?.at ?? 0, value: hit?.value ?? EMPTY(), version: hit?.version ?? null, pending: { version, promise } };
  return promise;
}

export const loadLiveOverlay = cache(async (): Promise<LiveOverlay> => {
  const version = await readVersion();
  const hit = memo.__liveOverlay;
  if (hit && Date.now() - hit.at < TTL_MS && (version === null || version === hit.version)) return hit.value;
  return refresh(version);
});

/** Con una lectura de hace menos de esto no se vuelve a la base (para que muchas direcciones inventadas no la golpeen). */
const FRESH_MS = 3_000;

/** El catálogo en vivo releído de la base aunque la marca no haya cambiado. Se usa antes de decir que un par no existe. */
export async function loadFreshOverlay(): Promise<LiveOverlay> {
  const hit = memo.__liveOverlay;
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.value;
  return refresh(await readVersion());
}
