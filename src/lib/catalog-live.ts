import "server-only";
import { cache } from "react";
import type { Client } from "@libsql/client";
import { getDb, getReadDb } from "@/lib/db";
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
}

export interface PriceOverride {
  price: number;
  /** 0 = sin precio anterior (no es promo). */
  priceBefore: number;
  hidden: boolean;
  /** Tallas fijadas a mano; null = las que traiga el par. */
  sizes: string[] | null;
}

// El layout lee esto en cada página: se guarda en memoria unos segundos para no ir a la base remota en cada visita.
const TTL_MS = 60_000;
const memo = globalThis as unknown as { __liveOverlay?: { at: number; value: LiveOverlay; pending?: Promise<LiveOverlay> } };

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

const EMPTY = (): LiveOverlay => ({ live: [], hidden: new Set<string>(), hiddenSizes: new Map(), overrides: new Map(), extras: [], featured: { pinned: [], out: new Set() }, bf: new Map(), arrivals: new Map() });

async function query(db: Client): Promise<LiveOverlay> {
  const [live, hidden, overrides, extras, featured, bf, arrivals] = await Promise.all([
    db.execute("SELECT payload FROM live_listings ORDER BY updated_at DESC, id"),
    db.execute("SELECT sku, sizes FROM catalog_hidden"),
    db.execute("SELECT sku, price, price_before, hidden, sizes FROM catalog_overrides"),
    db.execute("SELECT payload FROM catalog_extras ORDER BY created_at, id"),
    db.execute("SELECT slug, pinned FROM catalog_featured ORDER BY updated_at DESC"),
    db.execute("SELECT sku, price FROM bf_prices WHERE status = 'aprobado'"),
    db.execute("SELECT id, arrived_at FROM catalog_arrivals WHERE id NOT LIKE 'LIVE-%'"),
  ]);
  return {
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

/** Descarta lo guardado en memoria (lo llama la actualización del catálogo para que se vea al instante). */
export function resetLiveOverlay(): void {
  memo.__liveOverlay = undefined;
}

export const loadLiveOverlay = cache(async (): Promise<LiveOverlay> => {
  const hit = memo.__liveOverlay;
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  if (hit?.pending) return hit.pending;

  const pending = fetchOverlay()
    .then((value) => {
      memo.__liveOverlay = { at: Date.now(), value };
      return value;
    })
    .catch((e) => {
      console.error("[catalogo] no se pudo leer el catálogo en vivo:", e);
      // Si había una lectura anterior, se sigue mostrando esa en vez de vaciar el catálogo.
      if (hit) return hit.value;
      return EMPTY();
    });
  memo.__liveOverlay = { at: hit?.at ?? 0, value: hit?.value ?? EMPTY(), pending };
  return pending;
});

/** Con una lectura de hace menos de esto no se vuelve a la base (para que muchas direcciones inventadas no la golpeen). */
const FRESH_MS = 3_000;
let refreshing: Promise<LiveOverlay> | undefined;

/**
 * El catálogo en vivo releído de la base, sin esperar el minuto de memoria. Se usa antes de decir que un par no existe: otro
 * servidor pudo publicarlo hace segundos, y el "no encontrada" quedaría guardado varios minutos.
 */
export async function loadFreshOverlay(): Promise<LiveOverlay> {
  const hit = memo.__liveOverlay;
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.value;
  refreshing ??= fetchOverlay()
    .then((value) => {
      memo.__liveOverlay = { at: Date.now(), value };
      return value;
    })
    .catch((e) => {
      console.error("[catalogo] no se pudo releer el catálogo en vivo:", e);
      return hit?.value ?? EMPTY();
    })
    .finally(() => {
      refreshing = undefined;
    });
  return refreshing;
}
