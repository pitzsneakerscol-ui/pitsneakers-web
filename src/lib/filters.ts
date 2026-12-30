import { ProductGroup } from "@/types/product";
import { groupPriceRange, groupPromo, groupSizes } from "@/lib/grouping";

export type CatalogSearchParams = {
  marca?: string;
  talla?: string;
  precio?: string;
  estado?: string;
  fav?: string;
  /** Tipo de pieza dentro de streetwear: "ropa" o "accesorio". */
  tipo?: string;
  /** Orden de la lista: ver CATALOG_SORTS. */
  orden?: string;
};

export const CATALOG_SORTS = [
  { value: "", label: "Destacados" },
  { value: "nuevos", label: "Recién llegados" },
  { value: "menor", label: "Menor precio" },
  { value: "mayor", label: "Mayor precio" },
];

/** El precio que se ve en la tarjeta: el de oferta si lo hay; si no, el más bajo. Así el orden coincide con lo que se lee. */
const cardPrice = (g: ProductGroup) => groupPromo(g)?.price ?? groupPriceRange(g).min;

function sortGroups(groups: ProductGroup[], orden: string | undefined): ProductGroup[] {
  if (orden === "menor") return [...groups].sort((a, b) => cardPrice(a) - cardPrice(b));
  if (orden === "mayor") return [...groups].sort((a, b) => cardPrice(b) - cardPrice(a));
  if (orden === "nuevos") return [...groups].sort((a, b) => new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime());
  return groups;
}

export function applyCatalogFilters(
  groups: ProductGroup[],
  params: CatalogSearchParams
): ProductGroup[] {
  let result = groups;

  if (params.fav) {
    const wanted = new Set(params.fav.split(",").slice(0, 60));
    result = result.filter((g) => wanted.has(g.groupSlug));
  }

  if (params.tipo) {
    result = result.filter((g) => g.subcategory === params.tipo);
  }

  if (params.marca) {
    result = result.filter((g) => g.brand === params.marca);
  }

  if (params.talla) {
    result = result.filter((g) => groupSizes(g).includes(params.talla!));
  }

  if (params.estado) {
    result = result.filter((g) =>
      g.variants.some((v) => v.condition === params.estado)
    );
  }

  if (params.precio) {
    const [min, max] = params.precio.split("-").map(Number);
    result = result.filter((g) => {
      const range = groupPriceRange(g);
      return range.min <= max && range.max >= min;
    });
  }

  return sortGroups(result, params.orden);
}
