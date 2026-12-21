import type { ProductGroup } from "@/types/product";

/**
 * Sección de lujo: piezas de casas de moda (bolsos, billeteras, cinturones, accesorios, ropa y calzado). Un artículo entra
 * por su marca, sin importar en qué categoría del catálogo esté; así un par de Gucci sale aquí y también en sneakers.
 */

/** Casas de moda, en el orden en que se muestran. `aliases` son otras formas de escribir la marca. */
export const LUXURY_HOUSES: { name: string; aliases?: string[] }[] = [
  { name: "Louis Vuitton", aliases: ["lv"] },
  { name: "Gucci" },
  { name: "Dior", aliases: ["christian dior"] },
  { name: "Hermès", aliases: ["hermes"] },
  { name: "Chanel" },
  { name: "Prada" },
  { name: "Balenciaga" },
  { name: "Goyard" },
  { name: "Fendi" },
  { name: "Saint Laurent", aliases: ["ysl", "yves saint laurent"] },
  { name: "Bottega Veneta" },
  { name: "Burberry" },
  { name: "Versace" },
  { name: "Givenchy" },
  { name: "Celine" },
  { name: "Loewe" },
  { name: "Valentino" },
  { name: "Maison Margiela", aliases: ["margiela", "mm6"] },
  { name: "Cartier" },
  { name: "Rolex" },
];

const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

const HOUSE_BY_KEY = new Map<string, string>(
  LUXURY_HOUSES.flatMap((h) => [h.name, ...(h.aliases ?? [])].map((k) => [plain(k), h.name] as [string, string])),
);

/** La casa de moda de una marca del catálogo ("Gucci x Adidas" → "Gucci"), o null si no es de lujo. */
export function luxuryHouse(brand: string): string | null {
  // En una colaboración cuenta cualquiera de las marcas.
  for (const part of plain(brand).split(/ x | & /)) {
    const house = HOUSE_BY_KEY.get(part.trim());
    if (house) return house;
  }
  return null;
}

export const isLuxury = (g: Pick<ProductGroup, "brand">): boolean => luxuryHouse(g.brand) !== null;

/** Tipos de pieza de la sección. `key` es la subcategoría del catálogo; "calzado" son los pares (categoría sneakers). */
export const LUXURY_TYPES = [
  { key: "bolso", label: "Bolsos" },
  { key: "billetera", label: "Billeteras" },
  { key: "cinturon", label: "Cinturones" },
  { key: "accesorio", label: "Accesorios" },
  { key: "ropa", label: "Ropa" },
  { key: "calzado", label: "Calzado" },
] as const;

export type LuxuryTypeKey = (typeof LUXURY_TYPES)[number]["key"];

export function luxuryType(g: Pick<ProductGroup, "category" | "subcategory">): LuxuryTypeKey {
  if (g.category === "sneakers") return "calzado";
  const known = LUXURY_TYPES.find((t) => t.key === g.subcategory);
  return known ? known.key : "accesorio";
}

/** Estilos de bolso, reconocidos por palabras del nombre (en español o en inglés, como suelen venir). */
export const BAG_STYLES: { key: string; label: string; words: RegExp }[] = [
  { key: "mochila", label: "Mochilas", words: /\b(mochila|backpack|morral)\b/ },
  { key: "tote", label: "Tote", words: /\b(tote|neverfull|onthego|book tote|shopper)\b/ },
  { key: "cruzado", label: "Cruzados", words: /\b(crossbody|cruzado|bandolera|messenger|mensajero|sling)\b/ },
  { key: "hombro", label: "De hombro", words: /\b(shoulder|hombro|hobo|baguette|pochette accessoires)\b/ },
  { key: "mano", label: "De mano", words: /\b(top handle|de mano|speedy|alma|birkin|kelly|lady dior)\b/ },
  { key: "rinonera", label: "Riñoneras", words: /\b(belt bag|bumbag|bum bag|rinonera|canguro|waist)\b/ },
  { key: "viaje", label: "De viaje", words: /\b(duffle|duffel|keepall|viaje|maleta|luggage|weekender)\b/ },
  { key: "clutch", label: "Clutch y estuches", words: /\b(clutch|pouch|estuche|neceser|sobre|pochette)\b/ },
];

/** Estilo de un bolso según su nombre, o null si no se reconoce (o no es un bolso). */
export function bagStyle(g: Pick<ProductGroup, "category" | "subcategory" | "name">): string | null {
  if (luxuryType(g) !== "bolso") return null;
  const name = plain(g.name);
  return BAG_STYLES.find((s) => s.words.test(name))?.key ?? null;
}
