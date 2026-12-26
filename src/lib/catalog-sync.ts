import "server-only";
import assignmentsJson from "@/data/assignments.json";
import aliasesJson from "@/data/catalog-aliases.json";
import { getDb } from "@/lib/db";
import { markCatalogChanged } from "@/lib/catalog-live";
import { catalogIndex } from "@/lib/catalog-index";
import { fullTitle, linkedByBaseNameOnly, looseKey } from "@/lib/catalog-match";
import { getSyncProducts } from "@/lib/catalog-models";
import { removedAll } from "@/lib/removed-pairs";
import { usedPhotoIds } from "@/lib/used-pairs";
import { usedNoteSummary } from "@/lib/used-shared";
import type { SellerAssignment } from "@/lib/sheet-source";
import type { Product, ProductGroup } from "@/types/product";

const assignments = assignmentsJson as SellerAssignment[];

/** Equivalencias que decide el dueño: pares cargados a mano con este nombre son este modelo del catálogo (src/data/catalog-aliases.json). */
const aliasSlugByName = new Map((aliasesJson as { name: string; slug: string }[]).map((a) => [looseKey(a.name), a.slug]));

/** Así quedan marcados los pares que la plataforma carga sola en el inventario de un revendedor (ver seller-sync). */
export const AUTO_SOURCE = "Cargado por Pitsneakers";

const DAY = 86_400_000;
const NEW_DAYS = 14;

const loose = (v: string) => v.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9@]+/g, "");
const normSize = (v: string) => v.trim().toLowerCase().replace(",", ".");

export interface LiveRow {
  product: Product;
  sellerId: number;
  sellerName: string;
  /** Pares del stock del revendedor que respaldan esta publicación. */
  units: number;
}

export interface HiddenRow {
  sku: string;
  name: string;
  /** Tallas que salen de la web, para mostrar ("8, 9"). */
  size: string;
  /** Las mismas tallas una por una; vacío = sale el par completo (ya no queda ninguna). */
  sizes: string[];
  sellerId: number;
  sellerName: string;
}

/** Cómo se guardan las tallas ocultas de un par: "" = el par completo. */
export const hiddenSizesKey = (sizes: string[]): string => (sizes.length ? JSON.stringify(sizes) : "");

/** Un modelo del catálogo que se parece a lo que escribió el revendedor: lo confirma el dueño con un clic. */
export interface PendingSuggestion {
  /** Slug del grupo. */
  slug: string;
  brand: string;
  name: string;
  image: string;
}

export interface PendingRow {
  itemId: number;
  sellerId: number;
  sellerName: string;
  name: string;
  brand: string;
  colorway: string;
  /** Código que escribió el revendedor (suele ser el código de estilo). */
  sku: string;
  size: string;
  price: number;
  reason: string;
  suggestions: PendingSuggestion[];
}

/** Un par que quedó dos veces en el inventario de un revendedor: lo cargó a mano y la plataforma lo volvió a cargar por no reconocer el nombre. */
export interface DuplicateRow {
  /** El registro que cargó la plataforma: es el que sobra. */
  autoId: number;
  /** El registro que cargó el revendedor (con su costo y sus notas): es el que se conserva. */
  handId: number;
  sellerId: number;
  sellerName: string;
  /** Nombre del modelo en el catálogo. */
  model: string;
  /** Lo que escribió el revendedor. */
  typed: string;
  size: string;
  /** Slug e imagen del registro automático: pasan al registro del revendedor si no tenía. */
  slug: string;
  image: string;
}

/** Un par enlazado a un modelo que no es el suyo (mismo modelo base y talla, otro colorway): el nombre o el código dicen otra cosa. */
export interface RelinkRow {
  itemId: number;
  sellerId: number;
  sellerName: string;
  typed: string;
  size: string;
  from: string;
  /** Modelo correcto; "" si ese par todavía no tiene modelo en el catálogo (queda por completar). */
  to: string;
  toSlug: string;
  toImage: string;
}

export interface CatalogPlan {
  live: LiveRow[];
  hidden: HiddenRow[];
  pending: PendingRow[];
  duplicates: DuplicateRow[];
  relinks: RelinkRow[];
  /** Pares en stock que no se publican aparte porque el catálogo del archivo ya los muestra a nombre de su revendedor (ids del inventario). */
  covered: number[];
  /** Pares del archivo a los que su revendedor les cargó a mano una unidad hace poco: esa carga es su llegada más reciente (`at`). */
  reloaded: ReloadRow[];
  /** Por cada par en stock que el archivo ya publica: qué par del archivo lo muestra y a qué precio lo tiene el revendedor. */
  coveredBy: CoverRow[];
}

export interface CoverRow {
  itemId: number;
  sellerId: number;
  /** SKU y precio del par del archivo que lo muestra en la web. */
  sku: string;
  basePrice: number;
  basePriceBefore: number;
  /** Precio que el revendedor tiene puesto en su inventario. */
  price: number;
  /** El par del archivo es solo de este revendedor (nadie más tiene tallas ahí). */
  sole: boolean;
}

export interface ReloadRow {
  sku: string;
  /** Cuándo cargó el revendedor la unidad más reciente. */
  at: number;
  sellerId: number;
}

interface UserRow {
  id: number;
  name: string;
  keys: string[];
}

interface ItemRow {
  id: number;
  userId: number;
  name: string;
  brand: string;
  colorway: string;
  sku: string;
  size: string;
  condition: "nuevo" | "usado";
  status: string;
  slug: string;
  source: string;
  price: number;
  imageUrl: string;
  notes: string;
  /** Pares usados: solo los "aprobado" por el dueño se publican. */
  review: string;
  /** El dueño confirmó a mano el modelo de este par. */
  confirmed: boolean;
  createdAt: number;
}

/** El modelo del catálogo de un par del inventario y cómo se llegó a él. */
interface Resolved {
  group: ProductGroup;
  /** El par del catálogo que da nombre y datos a la publicación. */
  product: Product;
  image: string;
  via: "slug" | "alias" | "codigo" | "nombre" | "nombre+1" | "base";
  /** Otros modelos que también contienen el nombre escrito (solo al emparejar por nombre). */
  others: ProductGroup[];
}

const firstPhoto = (g: ProductGroup) => g.images.find((u) => u.startsWith("/products/")) ?? g.images[0] ?? "";

/**
 * Qué debe mostrar la web según el stock de los revendedores:
 *  - live: pares en stock que todavía no están en el catálogo del archivo, con modelo y foto del catálogo y precio del revendedor.
 *  - hidden: pares del catálogo del archivo cuyo revendedor ya los vendió (o los reservó) todos.
 *  - pending: pares en stock que no se pueden publicar solos (sin modelo, sin foto, sin precio o sin talla): los completa el dueño.
 *  - duplicates / relinks: registros repetidos o mal enlazados en los inventarios; no se publican dos veces y el dueño los corrige con un botón.
 * Los pares reservados no se muestran en la web.
 */
export async function computeCatalogPlan(now: number): Promise<CatalogPlan> {
  const db = await getDb();
  // Modelos del archivo y los que el dueño creó en el panel con una foto.
  const statics = await getSyncProducts();
  const index = catalogIndex(statics);
  const [usersRes, itemsRes] = await Promise.all([
    db.execute("SELECT id, username, email, display_name FROM users WHERE role != 'admin' AND suspended = 0"),
    db.execute("SELECT id, user_id, name, brand, colorway, sku, size, condition, status, catalog_slug, source, expected_price, image_url, notes, review_status, link_confirmed, created_at FROM items ORDER BY id"),
  ]);

  const users = new Map<number, UserRow>();
  for (const r of usersRes.rows) {
    const username = String(r.username);
    users.set(Number(r.id), {
      id: Number(r.id),
      name: String(r.display_name || username),
      keys: [username, String(r.email ?? ""), String(r.display_name ?? "")].filter(Boolean).map(loose),
    });
  }
  const userByKey = new Map<string, number>();
  for (const u of users.values()) for (const k of u.keys) if (!userByKey.has(k)) userByKey.set(k, u.id);
  const sellerName = (id: number) => users.get(id)?.name ?? "";

  const items: ItemRow[] = itemsRes.rows
    .filter((r) => users.has(Number(r.user_id)))
    .map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      name: String(r.name),
      brand: String(r.brand),
      colorway: String(r.colorway ?? ""),
      sku: String(r.sku ?? ""),
      size: String(r.size),
      condition: r.condition === "usado" ? "usado" : "nuevo",
      status: String(r.status),
      slug: String(r.catalog_slug),
      source: String(r.source ?? ""),
      price: Number(r.expected_price),
      imageUrl: String(r.image_url),
      notes: String(r.notes ?? ""),
      review: String(r.review_status ?? "aprobado"),
      confirmed: Number(r.link_confirmed ?? 0) === 1,
      createdAt: Number(r.created_at),
    }));

  const productBySlug = new Map<string, Product>();
  for (const p of statics) if (!productBySlug.has(p.slug)) productBySlug.set(p.slug, p);
  const fromGroup = (group: ProductGroup, via: Resolved["via"], others: ProductGroup[] = []): Resolved => ({ group, product: group.variants[0], image: firstPhoto(group), via, others });

  /** El modelo del catálogo por lo que el revendedor escribió: equivalencia del dueño, código de estilo o nombre (modelo + colorway). */
  const resolveTyped = (i: ItemRow): Resolved | null => {
    const aliasSlug = aliasSlugByName.get(looseKey(fullTitle(i.name, i.colorway))) ?? aliasSlugByName.get(looseKey(i.name));
    const aliasGroup = aliasSlug ? index.groupOf(aliasSlug) : null;
    if (aliasGroup) return fromGroup(aliasGroup, "alias");
    const r = index.matcher.resolve(i);
    const group = r ? index.group(r.model.slug) : null;
    if (!r || !group) return null;
    return fromGroup(group, r.how, r.others.map((o) => index.group(o.slug)).filter((g): g is ProductGroup => g !== null));
  };

  /** El modelo de un par: el que eligió al cargarlo (su slug) o, si no eligió o ese modelo ya no existe, el que dice su nombre. */
  const resolve = (i: ItemRow): Resolved | null => {
    if (i.slug) {
      const p = productBySlug.get(i.slug);
      const group = index.groupOf(i.slug);
      if (group) return { group, product: p ?? group.variants[0], image: p?.images[0] || firstPhoto(group), via: "slug", others: [] };
    }
    return resolveTyped(i);
  };

  // Unidades que el catálogo del archivo ya publica a nombre de cada revendedor: "usuario|slug del par|talla" -> cantidad.
  const covered = new Map<string, number>();
  const byUserAssignments: { a: SellerAssignment; userId: number }[] = [];
  for (const a of assignments) {
    const userId = userByKey.get(loose(a.seller));
    if (userId === undefined) continue;
    byUserAssignments.push({ a, userId });
    for (const size of a.sizes.length ? [...new Set(a.sizes)] : [""]) {
      const key = `${userId}|${a.slug}|${normSize(size)}`;
      covered.set(key, (covered.get(key) ?? 0) + (a.counts?.[size] ?? 1));
    }
  }
  // Lo mismo antes de irlo gastando: qué par, talla y revendedor publica el archivo.
  const assigned = new Set(covered.keys());
  /** Las llaves de cobertura de un modelo para un revendedor y una talla: sirve cualquiera de los pares del modelo. */
  const coverKeys = (userId: number, group: ProductGroup, size: string) => group.variants.map((v) => `${userId}|${v.slug}|${size}`);
  const coverLeft = (userId: number, group: ProductGroup, size: string) => coverKeys(userId, group, size).reduce((n, k) => n + (covered.get(k) ?? 0), 0);
  /** Gasta una unidad de cobertura de cualquiera de los pares del modelo. */
  // Quiénes tienen tallas en cada par del archivo (por si dos revendedores comparten uno).
  const ownersBySlug = new Map<string, Set<string>>();
  for (const a of assignments) ownersBySlug.set(a.slug, (ownersBySlug.get(a.slug) ?? new Set<string>()).add(loose(a.seller)));
  const coveredBy: CoverRow[] = [];
  const noteCover = (i: ItemRow, v: Product) =>
    coveredBy.push({ itemId: i.id, sellerId: i.userId, sku: v.id, basePrice: v.price, basePriceBefore: v.priceBefore ?? 0, price: i.price, sole: (ownersBySlug.get(v.slug)?.size ?? 0) === 1 });
  const takeCover = (i: ItemRow, r: Resolved, size: string) => {
    const v = r.group.variants.find((x) => (covered.get(`${i.userId}|${x.slug}|${size}`) ?? 0) > 0);
    if (!v) return false;
    const key = `${i.userId}|${v.slug}|${size}`;
    covered.set(key, (covered.get(key) ?? 0) - 1);
    noteCover(i, v);
    return true;
  };

  // Ocultar: el revendedor cargó el par y ya no le queda ninguna unidad en stock de esa talla (la vendió, la reservó o la borró
  // de su inventario). Si se le acabaron todas las tallas sale el par completo; si no, solo las tallas que ya no tiene.
  const removed = await removedAll();
  const hidden: HiddenRow[] = [];
  for (const { a, userId } of byUserAssignments) {
    const sizes = a.sizes.length ? [...new Set(a.sizes)] : [""];
    const gone = sizes.filter((size) => {
      const mine = items.filter((i) => i.userId === userId && i.slug === a.slug && normSize(i.size) === normSize(size));
      return mine.length + (removed.get(`${userId}|${a.slug}|${normSize(size)}`) ?? 0) > 0 && mine.every((i) => i.status !== "stock");
    });
    if (gone.length === 0) continue;
    hidden.push({ sku: a.sku, name: a.name, size: gone.join(", "), sizes: gone.length === sizes.length ? [] : gone, sellerId: userId, sellerName: users.get(userId)?.name ?? a.seller });
  }

  // Pares que cuentan para la web: en stock y, si son usados, ya aprobados por el dueño (los demás los revisa en Pares usados).
  const stock = items.filter((i) => i.status === "stock" && !(i.condition === "usado" && i.review !== "aprobado"));
  const resolved = new Map<number, Resolved | null>();
  for (const i of stock) resolved.set(i.id, resolve(i));

  // Fotos reales de los pares usados aprobados: cada uno es único y se publica solo, con sus propias fotos. Nunca se da por
  // publicado por el par (nuevo) del mismo modelo que el catálogo ya muestra.
  const usedPhotos = await usedPhotoIds(stock.filter((i) => i.condition === "usado").map((i) => i.id));
  const unique = (i: ItemRow) => (usedPhotos.get(i.id)?.length ?? 0) > 0;

  // Mal enlazados: el par apunta a un modelo, pero su código o su nombre son de otro (antes se enlazaba por el modelo base, sin
  // mirar el colorway, y dos pares de la misma talla quedaban cruzados). Aquí ya cuentan como lo que son; el dueño los corrige con un botón.
  const relinks: RelinkRow[] = [];
  const unlinked = new Set<number>();
  const assignedSlugs = new Map<number, Set<string>>();
  for (const { a, userId } of byUserAssignments) assignedSlugs.set(userId, (assignedSlugs.get(userId) ?? new Set<string>()).add(a.slug));
  const relinkRow = (i: ItemRow, from: ProductGroup) => ({ itemId: i.id, sellerId: i.userId, sellerName: sellerName(i.userId), typed: fullTitle(i.name, i.colorway), size: i.size.trim(), from: from.name });
  // Quién dice ser cada modelo por lo que escribió (sin enlace, o enlazado a otro): "usuario|modelo|talla".
  const claims = new Set<string>();
  const doubtful: { i: ItemRow; from: ProductGroup }[] = [];
  for (const i of stock) {
    const r = resolved.get(i.id);
    const size = normSize(i.size);
    if (r && r.via !== "slug") claims.add(`${i.userId}|${r.group.groupSlug}|${size}`);
    if (!r || r.via !== "slug" || i.source === AUTO_SOURCE || i.confirmed) continue;
    const typed = resolveTyped(i);
    if (typed && typed.via !== "nombre+1" && typed.via !== "base" && typed.group.groupSlug !== r.group.groupSlug) {
      // Si el catálogo le publica ese modelo y talla, se enlaza a ese par exacto; si no, al modelo.
      const mine = byUserAssignments.find((x) => x.userId === i.userId && typed.group.variants.some((v) => v.slug === x.a.slug) && x.a.sizes.some((sz) => normSize(sz) === size));
      relinks.push({ ...relinkRow(i, r.group), to: typed.group.name, toSlug: mine?.a.slug ?? typed.group.groupSlug, toImage: typed.image });
      resolved.set(i.id, typed);
      claims.add(`${i.userId}|${typed.group.groupSlug}|${size}`);
    } else if (!typed && assignedSlugs.get(i.userId)?.has(i.slug) && linkedByBaseNameOnly(i, { slug: r.group.groupSlug, brand: r.group.brand, name: r.group.name, colorway: r.group.colorway })) {
      doubtful.push({ i, from: r.group });
    }
  }
  // Un par enlazado solo por el modelo base y con otro colorway se suelta únicamente si el lugar que ocupa tiene dueño: otro par
  // del mismo revendedor y talla que sí es ese modelo. Sin eso puede ser el mismo par escrito de otra forma, y se deja como está.
  for (const { i, from } of doubtful) {
    if (!claims.has(`${i.userId}|${from.groupSlug}|${normSize(i.size)}`)) continue;
    relinks.push({ ...relinkRow(i, from), to: "", toSlug: "", toImage: "" });
    resolved.set(i.id, null);
    unlinked.add(i.id);
  }

  // Duplicados: el revendedor cargó el par a mano y la plataforma lo cargó otra vez (no reconoció el nombre). Sobran los registros
  // automáticos que exceden lo que el catálogo le publica a ese revendedor en ese modelo y talla; no cuentan como stock.
  const duplicates: DuplicateRow[] = [];
  const skip = new Set<number>();
  const buckets = new Map<string, { group: ProductGroup; userId: number; size: string; autos: ItemRow[]; hands: ItemRow[] }>();
  for (const i of stock) {
    const r = resolved.get(i.id);
    if (!r || unique(i)) continue;
    const size = normSize(i.size);
    const key = `${i.userId}|${r.group.groupSlug}|${size}`;
    const b = buckets.get(key) ?? { group: r.group, userId: i.userId, size, autos: [], hands: [] };
    (i.source === AUTO_SOURCE && r.via === "slug" ? b.autos : b.hands).push(i);
    buckets.set(key, b);
  }
  for (const b of buckets.values()) {
    const extra = b.autos.length + b.hands.length - coverLeft(b.userId, b.group, b.size);
    const n = Math.min(b.autos.length, b.hands.length, Math.max(0, extra));
    for (let k = 0; k < n; k++) {
      const auto = b.autos[k];
      const hand = b.hands[k];
      skip.add(auto.id);
      duplicates.push({
        autoId: auto.id,
        handId: hand.id,
        sellerId: b.userId,
        sellerName: sellerName(b.userId),
        model: b.group.name,
        typed: fullTitle(hand.name, hand.colorway),
        size: hand.size.trim(),
        slug: auto.slug,
        image: auto.imageUrl,
      });
    }
  }

  // Llegadas de pares que ya están en la página: el revendedor cargó a mano hace poco una unidad de un par que el archivo le publica
  // en esa talla. La fecha de esa carga es la llegada del par (las unidades que carga sola la plataforma no cuentan: no llegó nada).
  const reloaded = new Map<string, ReloadRow>();
  for (const i of stock) {
    const r = resolved.get(i.id);
    if (!r || skip.has(i.id) || unique(i) || i.source === AUTO_SOURCE || now - i.createdAt > NEW_DAYS * DAY) continue;
    const size = normSize(i.size);
    const mine = (slug: string) => assigned.has(`${i.userId}|${slug}|${size}`);
    const v = r.group.variants.find((x) => x.slug === i.slug && mine(x.slug)) ?? r.group.variants.find((x) => mine(x.slug));
    if (!v || v.id.startsWith("M-") || v.id.startsWith("LIVE-")) continue;
    if ((reloaded.get(v.id)?.at ?? 0) < i.createdAt) reloaded.set(v.id, { sku: v.id, at: i.createdAt, sellerId: i.userId });
  }

  // Publicar: pares en stock que el catálogo del archivo no cubre.
  const live = new Map<string, LiveRow>();
  const pending: PendingRow[] = [];
  const coveredIds: number[] = [];
  const suggestion = (g: ProductGroup): PendingSuggestion => ({ slug: g.groupSlug, brand: g.brand, name: fullTitle(g.name, g.colorway), image: firstPhoto(g) });
  const toPending = (i: ItemRow, reason: string, suggestions: PendingSuggestion[] = []) =>
    pending.push({ itemId: i.id, sellerId: i.userId, sellerName: sellerName(i.userId), name: i.name, brand: i.brand, colorway: i.colorway, sku: i.sku, size: i.size, price: i.price, reason, suggestions });

  // Primero cada par gasta la cobertura de la publicación exacta a la que está enlazado; lo que sobre lo usan después los demás
  // pares del mismo modelo. Así un par que ya estaba cubierto no le cede su lugar a otro del mismo modelo y talla.
  const isCovered = new Set<number>();
  for (const i of stock) {
    const r = resolved.get(i.id);
    if (skip.has(i.id) || unique(i) || !r || r.via !== "slug") continue;
    const key = `${i.userId}|${i.slug}|${normSize(i.size)}`;
    if ((covered.get(key) ?? 0) > 0 && r.group.variants.some((v) => v.slug === i.slug)) {
      covered.set(key, (covered.get(key) ?? 0) - 1);
      isCovered.add(i.id);
      const v = r.group.variants.find((x) => x.slug === i.slug);
      if (v) noteCover(i, v);
    }
  }

  for (const i of stock) {
    if (skip.has(i.id)) continue;
    const size = normSize(i.size);
    const model = resolved.get(i.id) ?? null;
    // Si el catálogo del archivo ya publica ese modelo y talla a nombre de este revendedor, el par ya está en la web.
    if (isCovered.has(i.id) || (model && !unique(i) && takeCover(i, model, size))) {
      coveredIds.push(i.id);
      continue;
    }
    if (!model) {
      const similar = index.matcher
        .suggest(i, 3)
        .map((x) => index.group(x.model.slug))
        .filter((g): g is ProductGroup => g !== null && firstPhoto(g).startsWith("/products/"))
        .map(suggestion);
      toPending(i, i.slug && !unlinked.has(i.id) ? "El modelo ya no está en el catálogo: falta foto" : "Sin modelo del catálogo: falta foto", similar);
      continue;
    }
    // El nombre también cabe en otro modelo que este revendedor ya tiene publicado en esta talla ("UNC" dentro de "UNC Toe"): que el dueño diga cuál es.
    const twin = model.via === "nombre" && !unique(i) ? model.others.find((g) => coverLeft(i.userId, g, size) > 0) : undefined;
    if (twin) {
      toPending(i, `Puede ser «${twin.name}», que ya tiene publicado en esta talla: confirma cuál es`, [suggestion(twin), suggestion(model.group)]);
      continue;
    }
    if (!model.image.startsWith("/products/")) {
      toPending(i, "El modelo del catálogo no tiene foto");
      continue;
    }
    if (!(i.price >= 10_000)) {
      toPending(i, "Falta el precio");
      continue;
    }
    if (!size) {
      toPending(i, "Falta la talla");
      continue;
    }

    const m = model.product;
    const photoIds = usedPhotos.get(i.id) ?? [];
    // Un par usado con fotos propias es único: no se junta con otros iguales.
    const key = photoIds.length > 0 ? `usado|${i.id}` : `${i.userId}|${m.slug}|${size}|${i.price}|${i.condition}`;
    const existing = live.get(key);
    if (existing) {
      existing.units++;
      continue;
    }
    const product: Product = {
      id: `LIVE-${i.id}`,
      slug: `${m.slug}-live-${i.id}`,
      name: m.name,
      brand: m.brand,
      ...(m.colorway ? { colorway: m.colorway } : {}),
      category: m.category,
      ...(m.subcategory ? { subcategory: m.subcategory } : {}),
      price: i.price,
      promo: false,
      sizes: [i.size.trim()],
      condition: i.condition,
      description:
        i.condition === "usado"
          ? `${usedNoteSummary(i.notes) ?? "Usado."} ${photoIds.length > 0 ? "Fotos reales del par. " : ""}Comisión incluida en el precio.`
          : "Nuevo con caja. Comisión incluida en el precio.",
      images: [model.image],
      ...(photoIds.length > 0 ? { photos: photoIds.map((id) => `/api/usados/foto/${id}`) } : {}),
      featured: false,
      isNew: now - i.createdAt < NEW_DAYS * DAY,
      dateAdded: new Date(i.createdAt).toISOString(),
    };
    live.set(key, { product, sellerId: i.userId, sellerName: sellerName(i.userId), units: 1 });
  }

  return { live: [...live.values()], hidden, pending, duplicates, relinks, covered: coveredIds, reloaded: [...reloaded.values()], coveredBy };
}

export interface CatalogState {
  live: Map<string, { name: string; size: string; price: number }>;
  /** SKU oculto -> sus tallas ocultas tal como se guardan ("" = el par completo). */
  hidden: Map<string, string>;
  updatedAt: number | null;
}

/** Lo que la web muestra ahora (lo que dejó la última actualización). */
export async function getCatalogState(): Promise<CatalogState> {
  const db = await getDb();
  const [live, hidden, meta] = await Promise.all([
    db.execute("SELECT id, payload FROM live_listings"),
    db.execute("SELECT sku, sizes FROM catalog_hidden"),
    db.execute("SELECT updated_at FROM catalog_sync WHERE id = 1"),
  ]);
  return {
    live: new Map(
      live.rows.map((r) => {
        const p = JSON.parse(String(r.payload)) as Product;
        return [String(r.id), { name: p.name, size: p.sizes.join(", "), price: p.price }];
      })
    ),
    hidden: new Map(hidden.rows.map((r) => [String(r.sku), String(r.sizes ?? "")])),
    updatedAt: meta.rows[0] ? Number(meta.rows[0].updated_at) : null,
  };
}

const hideStatement = (h: HiddenRow, now: number) => ({
  sql: "INSERT OR REPLACE INTO catalog_hidden (sku, reason, sizes, seller_id, updated_at) VALUES (?, ?, ?, ?, ?)",
  args: [h.sku, `${h.name} · ${h.sellerName}`, hiddenSizesKey(h.sizes), h.sellerId, now],
});

/** Anota cuándo llegó a la web una publicación o un par del archivo. Si ya tenía fecha, queda la más reciente. */
const arrivalStatement = (id: string, at: number) => ({
  sql: "INSERT INTO catalog_arrivals (id, arrived_at) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET arrived_at = MAX(arrived_at, excluded.arrived_at)",
  args: [id, at],
});

/**
 * La fecha con la que una publicación entra al calendario de llegadas: el día en que salió por primera vez en la web, no el día en
 * que el revendedor la escribió en su inventario (puede haber esperado semanas en "Por completar"). Las que ya estaban publicadas
 * antes de que existiera este registro conservan la fecha de carga.
 */
function stampArrival(p: Product, known: Map<string, number>, wasLive: boolean, now: number): Product {
  const at = known.get(p.id) ?? (wasLive ? new Date(p.dateAdded).getTime() : now);
  return { ...p, isNew: now - at < NEW_DAYS * DAY, dateAdded: new Date(at).toISOString() };
}

/** Guarda el plan: desde este momento la web muestra estos pares y oculta esos SKU. */
export async function applyCatalogPlan(plan: CatalogPlan, now: number): Promise<void> {
  const db = await getDb();
  const [liveNow, arrivalsNow] = await Promise.all([db.execute("SELECT id FROM live_listings"), db.execute("SELECT id, arrived_at FROM catalog_arrivals")]);
  const wasLive = new Set(liveNow.rows.map((r) => String(r.id)));
  const known = new Map(arrivalsNow.rows.map((r) => [String(r.id), Number(r.arrived_at)]));
  const live = plan.live.map((l) => ({ ...l, product: stampArrival(l.product, known, wasLive.has(l.product.id), now) }));
  await db.batch([
    { sql: "DELETE FROM live_listings", args: [] },
    ...live.map((l) => ({
      sql: "INSERT INTO live_listings (id, seller_id, payload, updated_at) VALUES (?, ?, ?, ?)",
      args: [l.product.id, l.sellerId, JSON.stringify(l.product), now],
    })),
    ...live.filter((l) => !known.has(l.product.id)).map((l) => arrivalStatement(l.product.id, new Date(l.product.dateAdded).getTime())),
    // Pares del archivo a los que les llegó una unidad: su fecha en el calendario es la de esa carga.
    ...plan.reloaded.filter((r) => (known.get(r.sku) ?? 0) < r.at).map((r) => arrivalStatement(r.sku, r.at)),
    { sql: "DELETE FROM catalog_hidden", args: [] },
    ...plan.hidden.map((h) => hideStatement(h, now)),
    {
      sql: `INSERT INTO catalog_sync (id, updated_at, live, hidden, pending) VALUES (1, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, live = excluded.live, hidden = excluded.hidden, pending = excluded.pending`,
      args: [now, plan.live.length, plan.hidden.length, plan.pending.length],
    },
  ]);
  await markCatalogChanged();
}

/** Lo que identifica una publicación en vivo sin importar de qué registro del inventario salió: modelo, talla, precio y estado. */
const liveSignature = (p: Product) => `${p.slug.replace(/-live-\d+$/, "")}|${normSize(p.sizes[0] ?? "")}|${p.price}|${p.condition}`;

/**
 * Cuando un revendedor carga, borra, reserva, libera o vende un par, la web queda al día al instante con lo que ya estaba aprobado,
 * sin esperar a "Actualizar catálogo":
 *  - sus publicaciones en vivo que ya no tienen respaldo en su stock salen (si le queda otra unidad igual, la publicación sigue);
 *  - sus pares del catálogo del archivo se ocultan, completos o por talla, y vuelven a mostrarse si los tiene otra vez en stock;
 *  - si cargó una unidad de un par que el archivo ya le publica, ese par sube en el calendario de llegadas con la fecha de la carga.
 * No publica pares nuevos: eso sigue pasando por el dueño. Devuelve true si la web cambió.
 */
export async function syncSellerRemovals(sellerId: number, now: number): Promise<boolean> {
  const db = await getDb();
  const plan = await computeCatalogPlan(now);
  const [liveRes, hiddenRes, arrivalsRes] = await Promise.all([
    db.execute({ sql: "SELECT id, payload FROM live_listings WHERE seller_id = ?", args: [sellerId] }),
    db.execute("SELECT sku, sizes, seller_id FROM catalog_hidden"),
    db.execute("SELECT id, arrived_at FROM catalog_arrivals"),
  ]);
  const known = new Map(arrivalsRes.rows.map((r) => [String(r.id), Number(r.arrived_at)]));
  const statements: { sql: string; args: (string | number)[] }[] = [];

  const mine = plan.live.filter((l) => l.sellerId === sellerId);
  const planned = new Set(mine.map((l) => l.product.id));
  const published = new Set(liveRes.rows.map((r) => String(r.id)));
  const taken = new Set<string>();
  for (const r of liveRes.rows) {
    const id = String(r.id);
    if (planned.has(id)) continue;
    statements.push({ sql: "DELETE FROM live_listings WHERE id = ?", args: [id] });
    // El registro que daba nombre a la publicación ya no está, pero al revendedor le queda otra unidad igual: sigue publicada con ese registro.
    const old = JSON.parse(String(r.payload)) as Product;
    const next = old.photos?.length ? undefined : mine.find((l) => !published.has(l.product.id) && !taken.has(l.product.id) && !l.product.photos?.length && liveSignature(l.product) === liveSignature(old));
    if (!next) continue;
    taken.add(next.product.id);
    // Es la misma publicación con otro registro: conserva su fecha de llegada.
    const kept = { ...next.product, isNew: old.isNew, dateAdded: old.dateAdded };
    statements.push({ sql: "INSERT OR REPLACE INTO live_listings (id, seller_id, payload, updated_at) VALUES (?, ?, ?, ?)", args: [kept.id, sellerId, JSON.stringify(kept), now] });
    if (!known.has(kept.id)) statements.push(arrivalStatement(kept.id, new Date(kept.dateAdded).getTime()));
  }

  const wanted = new Map(plan.hidden.filter((h) => h.sellerId === sellerId).map((h) => [h.sku, h]));
  const current = new Map(hiddenRes.rows.map((r) => [String(r.sku), { sizes: String(r.sizes ?? ""), sellerId: Number(r.seller_id ?? 0) }]));
  for (const h of wanted.values()) {
    if (current.get(h.sku)?.sizes === hiddenSizesKey(h.sizes)) continue;
    statements.push(hideStatement(h, now));
  }
  for (const [sku, row] of current) {
    if (row.sellerId !== sellerId || wanted.has(sku)) continue;
    statements.push({ sql: "DELETE FROM catalog_hidden WHERE sku = ?", args: [sku] });
  }
  // Un par del archivo al que le cargó a mano una unidad: llega con la fecha de esa carga.
  for (const r of plan.reloaded) {
    if (r.sellerId === sellerId && (known.get(r.sku) ?? 0) < r.at) statements.push(arrivalStatement(r.sku, r.at));
  }

  if (statements.length === 0) return false;
  await db.batch(statements, "write");
  await markCatalogChanged();
  return true;
}

/** Lo mismo que liveSignature pero sin el precio: la misma publicación de un revendedor aunque le haya cambiado el precio. */
const liveIdentity = (p: Product) => `${p.slug.replace(/-live-\d+$/, "")}|${normSize(p.sizes[0] ?? "")}|${p.condition}`;

export type PriceSync = "web" | "sin-cambio" | "varias-tallas" | "compartido" | "no-publicado";

/**
 * Cuando un revendedor le cambia el precio a un par que ya está en la web, la web queda con ese precio al instante:
 *  - si es una publicación en vivo suya, se actualiza (y si con el cambio una publicación de varias unidades se parte en dos precios, sale la nueva);
 *  - si es un par del archivo que solo él tiene, se guarda como ajuste de precio de ese par. Un par del archivo lleva un solo precio
 *    para todas sus tallas: si le quedan otras tallas a otro precio no se toca (que las iguale o lo arregle el dueño).
 * No publica pares que el dueño todavía no haya aprobado. Devuelve qué pasó, para decírselo al revendedor.
 */
export async function syncSellerPrice(sellerId: number, itemId: number, now: number): Promise<PriceSync> {
  const db = await getDb();
  const plan = await computeCatalogPlan(now);
  const statements: { sql: string; args: (string | number | null)[] }[] = [];
  let result: PriceSync = "no-publicado";

  const overrideOf = async (sku: string) => (await db.execute({ sql: "SELECT price, price_before, hidden, sizes FROM catalog_overrides WHERE sku = ?", args: [sku] })).rows[0];

  // Publicaciones en vivo de este revendedor: precio nuevo en las que ya están, y las que nacen de partir una ya publicada.
  const liveRes = await db.execute({ sql: "SELECT id, payload FROM live_listings WHERE seller_id = ?", args: [sellerId] });
  const published = new Map(liveRes.rows.map((r) => [String(r.id), JSON.parse(String(r.payload)) as Product]));
  const mine = plan.live.filter((l) => l.sellerId === sellerId);
  for (const l of mine) {
    const old = published.get(l.product.id);
    if (old) {
      if (old.price === l.product.price) continue;
      statements.push({ sql: "UPDATE live_listings SET payload = ?, updated_at = ? WHERE id = ?", args: [JSON.stringify({ ...old, price: l.product.price }), now, l.product.id] });
      // Si el dueño le había puesto un ajuste a mano a esa publicación, el precio nuevo del revendedor lo reemplaza (lo demás del ajuste queda).
      const o = await overrideOf(l.product.id);
      if (o) statements.push({ sql: "UPDATE catalog_overrides SET price = ?, price_before = ?, updated_at = ? WHERE sku = ?", args: [l.product.price, Number(o.price_before) > l.product.price ? Number(o.price_before) : 0, now, l.product.id] });
      result = "web";
      continue;
    }
    if (l.product.photos?.length) continue;
    const twin = [...published.values()].find((x) => !x.photos?.length && liveIdentity(x) === liveIdentity(l.product));
    if (!twin) continue;
    const kept = { ...l.product, isNew: twin.isNew, dateAdded: twin.dateAdded };
    statements.push({ sql: "INSERT OR REPLACE INTO live_listings (id, seller_id, payload, updated_at) VALUES (?, ?, ?, ?)", args: [kept.id, sellerId, JSON.stringify(kept), now] });
    statements.push(arrivalStatement(kept.id, new Date(kept.dateAdded).getTime()));
    result = "web";
  }
  // Una publicación suya que ya no tiene respaldo a ese precio (todas las unidades cambiaron) sale: la reemplaza la del precio nuevo.
  const planned = new Set(mine.map((l) => l.product.id));
  for (const [id, old] of published) {
    if (planned.has(id) || old.photos?.length) continue;
    if (mine.some((l) => liveIdentity(l.product) === liveIdentity(old))) statements.push({ sql: "DELETE FROM live_listings WHERE id = ?", args: [id] });
  }

  // Par del archivo: el precio del revendedor pasa a ser el ajuste de precio de ese par.
  const cover = plan.coveredBy.find((c) => c.itemId === itemId && c.sellerId === sellerId);
  if (cover) {
    const siblings = plan.coveredBy.filter((c) => c.sku === cover.sku);
    if (!cover.sole || siblings.some((c) => c.sellerId !== sellerId)) result = "compartido";
    else if (siblings.some((c) => c.price !== cover.price)) result = "varias-tallas";
    else if (cover.price >= 10_000) {
      const o = await overrideOf(cover.sku);
      const shown = o ? Number(o.price) : cover.basePrice;
      if (shown === cover.price) result = "sin-cambio";
      else {
        const before = Math.max(o ? Number(o.price_before) : 0, cover.basePriceBefore);
        statements.push({
          sql: `INSERT INTO catalog_overrides (sku, price, price_before, hidden, sizes, updated_at) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(sku) DO UPDATE SET price = excluded.price, price_before = excluded.price_before, updated_at = excluded.updated_at`,
          args: [cover.sku, cover.price, before > cover.price ? before : 0, o ? Number(o.hidden) : 0, o?.sizes == null ? null : String(o.sizes), now],
        });
        result = "web";
      }
    }
  }

  if (statements.length > 0) {
    await db.batch(statements, "write");
    await markCatalogChanged();
  }
  return result;
}
