import productsFallback from "@/data/products.json";
import { isLuxury } from "@/lib/luxury";
import { luxuryConfig } from "@/config/luxury";
import arrivalDates from "@/data/arrival-dates.json";
import { Product, ProductCategory, ProductGroup } from "@/types/product";
import { siteConfig } from "@/config/site";
import { fetchProductsFromSheet } from "@/lib/sheet-source";
import { groupPriceRange, groupProducts, groupPromo } from "@/lib/grouping";
import { loadFreshOverlay, loadLiveOverlay, normSizeKey, type LiveOverlay, type PriceOverride } from "@/lib/catalog-live";
import { bfPricesLive, campaignMarkup } from "@/lib/sale";
import { applyCampaignMarkup } from "@/lib/campaign-pricing";
import { applyStockChecks } from "@/lib/stock-check";
import { modelStoryOf } from "@/lib/model-stories";

/**
 * Fecha real de llegada de pares del CSV (SKU → fecha ISO). Los del CSV traen una fecha de relleno (1970) y por eso quedan
 * siempre debajo de los que se suben desde el panel en el "Calendario de llegadas"; con una fecha aquí entran en su lugar.
 */
const ARRIVAL_DATES = arrivalDates as Record<string, string>;
const withArrivalDates = (products: Product[]): Product[] =>
  products.map((p) => {
    const d = ARRIVAL_DATES[p.id] ? new Date(ARRIVAL_DATES[p.id]) : null;
    return d && !Number.isNaN(d.getTime()) ? { ...p, dateAdded: d.toISOString() } : p;
  });

async function loadProducts(): Promise<Product[]> {
  if (!siteConfig.productsSheetUrl) {
    return productsFallback as Product[];
  }

  try {
    const products = await fetchProductsFromSheet(siteConfig.productsSheetUrl);
    return products.length > 0 ? products : (productsFallback as Product[]);
  } catch (err) {
    console.error(
      "No se pudo leer el Google Sheet de productos, usando el respaldo local.",
      err
    );
    return productsFallback as Product[];
  }
}

/** El catálogo del archivo (o de la hoja), sin los pares en vivo ni los ocultos. */
export async function getStaticProducts(): Promise<Product[]> {
  return loadProducts();
}

/** Aplica los ajustes manuales del admin: precio, precio anterior (promo), tallas y pares ocultos. */
export function applyOverrides(products: Product[], overrides: Map<string, PriceOverride>): Product[] {
  if (overrides.size === 0) return products;
  const out: Product[] = [];
  for (const p of products) {
    const o = overrides.get(p.id);
    if (!o) {
      out.push(p);
      continue;
    }
    if (o.hidden || o.sizes?.length === 0) continue;
    const priceBefore = o.priceBefore > o.price ? o.priceBefore : undefined;
    out.push({ ...p, price: o.price, priceBefore, promo: priceBefore !== undefined, sizes: o.sizes ?? p.sizes });
  }
  return out;
}

/** Precio de Black Friday: el que puso el revendedor, solo si es menor al actual. El precio de antes pasa a ser el "antes" de la oferta. */
export function applyBfPrices(products: Product[], bf: Map<string, number>): Product[] {
  if (bf.size === 0) return products;
  return products.map((p) => {
    const price = bf.get(p.id);
    if (!price || price >= p.price) return p;
    return { ...p, price, priceBefore: Math.max(p.priceBefore ?? 0, p.price), promo: true };
  });
}

async function loadCatalog(overlay?: LiveOverlay): Promise<{ products: Product[]; bf: Map<string, number> }> {
  // Mientras la sección de Lujo esté velada, sus piezas (LUX-…) no salen en ningún lado de la tienda.
  const base = withArrivalDates(await loadProducts()).filter((p) => !(luxuryConfig.locked && p.id.startsWith("LUX-")));
  const { live, hidden, hiddenSizes, overrides, extras, bf, arrivals, checks } = overlay ?? (await loadLiveOverlay());
  // Del archivo salen los pares que su revendedor ya no tiene y, de los que siguen, las tallas que se le acabaron.
  const inStock = base.flatMap((raw) => {
    if (hidden.has(raw.id)) return [];
    // Un par al que su revendedor le cargó otra unidad lleva la fecha de esa carga, no la del archivo.
    const back = arrivals.get(raw.id);
    const p = back && back > new Date(raw.dateAdded).getTime() ? { ...raw, dateAdded: new Date(back).toISOString() } : raw;
    const gone = hiddenSizes.get(p.id);
    if (!gone) return [p];
    const sizes = p.sizes.filter((s) => !gone.has(normSizeKey(s)));
    return sizes.length > 0 ? [{ ...p, sizes }] : [];
  });
  return { products: applyStockChecks(applyOverrides([...inStock, ...live, ...extras], overrides), checks), bf };
}

const byNewest = (a: Product, b: Product) => new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime();

/** El catálogo con sus precios normales (sin el precio de Black Friday): lo que ven los revendedores para poner su oferta. */
export async function getRegularProducts(): Promise<Product[]> {
  return [...(await loadCatalog()).products].sort(byNewest);
}

export async function getAllProducts(overlay?: LiveOverlay): Promise<Product[]> {
  const { products, bf } = await loadCatalog(overlay);
  // Precio de Black Friday de los revendedores (si toca) y, encima, el aumento de la campaña que cubre el envío gratis.
  return [...applyCampaignMarkup(applyBfPrices(products, bfPricesLive() ? bf : new Map()), campaignMarkup())].sort(byNewest);
}

/**
 * Adelanto de una campaña que todavía no arranca: las siluetas con al menos un par que va a bajar de precio cuando empiece
 * (los precios de Black Friday que pusieron los revendedores y ya están aprobados). Llevan su precio de hoy: el de la oferta
 * no se revela hasta que arranque. `markup` es lo que la campaña le suma a cada par en oferta (si con eso no baja, no cuenta).
 */
export async function getCampaignTeaserGroups(markup: number): Promise<ProductGroup[]> {
  const { products, bf } = await loadCatalog();
  if (bf.size === 0) return [];
  const drops = new Set(products.filter((p) => (bf.get(p.id) ?? Infinity) + markup < p.price).map((p) => p.id));
  if (drops.size === 0) return [];
  return photosFirst(groupProducts(products).filter((g) => g.variants.some((v) => drops.has(v.id)))).sort(
    (a, b) => groupPriceRange(b).max - groupPriceRange(a).max
  );
}

export async function getAllGroups(overlay?: LiveOverlay): Promise<ProductGroup[]> {
  const products = await getAllProducts(overlay);
  return groupProducts(products).sort(
    (a, b) => new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime()
  );
}

export async function getGroupBySlug(slug: string): Promise<ProductGroup | undefined> {
  const find = (groups: ProductGroup[]) => groups.find((g) => g.groupSlug === slug);
  // Si no está, puede ser un par recién publicado que este servidor todavía no conoce: se relee el catálogo antes de darlo por perdido.
  return find(await getAllGroups()) ?? find(await getAllGroups(await loadFreshOverlay()));
}

export async function getGroupsByCategory(
  category: ProductCategory
): Promise<ProductGroup[]> {
  const groups = await getAllGroups();
  // Los pares sin foto van al final: el catálogo abre con lo que ya se puede ver bien.
  return photosFirst(groups.filter((g) => g.category === category));
}

// Coleccionables: figuras, cartas y otros objetos de colección (no son sneakers). Se reconocen por marca o por palabras del nombre.
const COLLECTIBLE_BRANDS = ["labubu", "pokemon", "pop mart", "bearbrick", "funko", "kaws", "hot wheels", "lego"];
const COLLECTIBLE_WORDS = /\b(figuras?|peluche|bearbrick|labubu|funko|coleccionables?)\b/;
const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function isCollectible(g: Pick<ProductGroup, "category" | "brand" | "name" | "subcategory">): boolean {
  // La ropa nunca es coleccionable (por ejemplo una camiseta que dice "Card" en el nombre).
  if (g.category === "sneakers" || g.subcategory === "ropa") return false;
  return COLLECTIBLE_BRANDS.includes(plain(g.brand)) || COLLECTIBLE_WORDS.test(plain(g.name));
}

export async function getCollectibleGroups(): Promise<ProductGroup[]> {
  const groups = await getAllGroups();
  return photosFirst(groups.filter(isCollectible));
}

/** Piezas de casas de moda (bolsos, billeteras, calzado…), ver src/lib/luxury.ts. */
export async function getLuxuryGroups(): Promise<ProductGroup[]> {
  const groups = await getAllGroups();
  return photosFirst(groups.filter(isLuxury));
}

export async function getPromoGroups(): Promise<ProductGroup[]> {
  const groups = await getAllGroups();
  return groups.filter((g) => groupPromo(g) !== null);
}

/** Los que tienen foto van primero: la portada no debería mostrar tarjetas vacías. */
function photosFirst(groups: ProductGroup[]): ProductGroup[] {
  return [...groups.filter((g) => g.images.length > 0), ...groups.filter((g) => g.images.length === 0)];
}

// Pares fijados desde el código al inicio de Destacados (por el groupSlug del modelo); el admin puede sacarlos desde la página del producto.
const FEATURED_PINNED = ["adidas-jellyfish-red", "adidas-jellyfish-storm"];

/**
 * Destacados: primero los que el admin fijó (el último fijado va primero), luego los fijados en el código y al final los pares
 * más costosos (por el precio de su talla más cara). Solo sneakers con foto, y nunca los que el admin sacó de la lista.
 */
export async function getFeaturedGroups(limit = 6): Promise<ProductGroup[]> {
  const [groups, { featured }] = await Promise.all([getAllGroups(), loadLiveOverlay()]);
  const pool = groups.filter((g) => g.category === "sneakers" && g.images.length > 0 && !featured.out.has(g.groupSlug));
  const order = [...featured.pinned, ...FEATURED_PINNED.filter((s) => !featured.pinned.includes(s))];
  const pinned = order
    .map((slug) => pool.find((g) => g.groupSlug === slug))
    .filter((g): g is ProductGroup => g !== undefined);
  const rest = pool
    .filter((g) => !pinned.includes(g))
    .sort((a, b) => groupPriceRange(b).max - groupPriceRange(a).max);
  return [...pinned, ...rest].slice(0, limit);
}

// Mínimo de tarjetas en la página de lanzamientos, aunque haya pocos marcados como nuevos.
const MIN_ARRIVALS = 12;

// Un par con fecha real de llegada (ver arrival-dates.json) cuenta como nuevo durante este tiempo, igual que los del panel.
const NEW_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const isFreshArrival = (g: ProductGroup) => {
  const t = new Date(g.dateAdded).getTime();
  return g.isNew || (t >= Date.UTC(2024, 0, 1) && Date.now() - t < NEW_WINDOW_MS);
};

export async function getNewArrivalGroups(limit?: number): Promise<ProductGroup[]> {
  const groups = await getAllGroups();
  const news = photosFirst(groups.filter(isFreshArrival));
  // Los marcados como lanzamiento van primero; si son pocos, se completa con lo más reciente para que la sección no quede casi vacía.
  const min = limit ?? MIN_ARRIVALS;
  const pool =
    news.length >= min
      ? news
      : [...news, ...photosFirst(groups.filter((g) => !isFreshArrival(g))).slice(0, min - news.length)];
  return typeof limit === "number" ? pool.slice(0, limit) : pool;
}

export async function getRelatedGroups(
  group: ProductGroup,
  limit = 4
): Promise<ProductGroup[]> {
  const groups = await getAllGroups();
  const pool = photosFirst(groups.filter((g) => g.groupSlug !== group.groupSlug && g.category === group.category));
  // Primero los otros colores del mismo modelo (Jordan 4 con Jordan 4), después la misma marca y al final lo demás.
  const model = modelStoryOf(group)?.key;
  const same = model ? pool.filter((g) => modelStoryOf(g)?.key === model) : [];
  const brand = pool.filter((g) => !same.includes(g) && g.brand === group.brand);
  const rest = pool.filter((g) => !same.includes(g) && !brand.includes(g));
  return [...same, ...brand, ...rest].slice(0, limit);
}

export async function getBrands(category?: ProductCategory): Promise<string[]> {
  const products = await getAllProducts();
  const pool = category ? products.filter((p) => p.category === category) : products;
  return Array.from(new Set(pool.map((p) => p.brand))).sort();
}

export async function getSizes(category?: ProductCategory): Promise<string[]> {
  const products = await getAllProducts();
  const pool = category ? products.filter((p) => p.category === category) : products;
  const all = new Set<string>();
  pool.forEach((p) => p.sizes.forEach((s) => all.add(s)));
  return Array.from(all).sort((a, b) => parseFloat(a) - parseFloat(b));
}
