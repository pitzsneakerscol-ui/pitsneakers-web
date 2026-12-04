import type { ProductGroup } from "@/types/product";
import { EU, fmtSize, toMen } from "@/lib/sizes";

/**
 * Secciones "Mujer" y "Hombre" del catálogo. Los pares no llevan género: cada sección se arma sola con las tallas que
 * tiene disponibles cada par en ese momento, así que cuando una talla se agota o entra una nueva, el par sale o entra solo.
 */
export type Gender = "mujer" | "hombre";

/** Mujer: hasta esta talla US de hombre (7 US = 40 EU), más las tallas marcadas de mujer (W) y de niño grande (Y). */
export const WOMEN_MAX_US = 7;
/** Hombre: desde esta talla US (6.5 US = 39 EU). Las tallas 39 y 40 salen en las dos secciones. */
export const MEN_MIN_US = 6.5;

export const GENDER_LABEL: Record<Gender, string> = { mujer: "Mujer", hombre: "Hombre" };
export const GENDER_PATH: Record<Gender, string> = { mujer: "/mujer", hombre: "/hombre" };

const eu = (us: number) => (EU[us] === undefined ? "" : fmtSize(EU[us]));

/** Explicación corta de qué tallas entran en la sección (se muestra en la página). */
export const GENDER_RANGE: Record<Gender, string> = {
  mujer: `hasta la talla ${eu(WOMEN_MAX_US)} (${fmtSize(WOMEN_MAX_US)} US)`,
  hombre: `desde la talla ${eu(MEN_MIN_US)} (${fmtSize(MEN_MIN_US)} US)`,
};

/** Si una talla publicada ("9", "7.5W", "5Y") entra en la sección. */
export function sizeFits(size: string, gender: Gender): boolean {
  const s = size.trim();
  const marked = /[wy]$/i.test(s);
  if (gender === "mujer") {
    if (marked) return true;
    const m = toMen(s);
    return m !== null && m <= WOMEN_MAX_US;
  }
  if (marked) return false;
  const m = toMen(s);
  return m !== null && m >= MEN_MIN_US;
}

/**
 * Los sneakers que hoy tienen al menos una talla de la sección. Cada par queda solo con las tallas (y los precios)
 * que le sirven a esa sección, para que el filtro de talla y el "desde $" muestren lo que de verdad se puede comprar.
 */
export function groupsForGender(groups: ProductGroup[], gender: Gender): ProductGroup[] {
  const out: ProductGroup[] = [];
  for (const g of groups) {
    if (g.category !== "sneakers") continue;
    const variants = g.variants
      .map((v) => ({ ...v, sizes: v.sizes.filter((s) => sizeFits(s, gender)) }))
      .filter((v) => v.sizes.length > 0);
    if (variants.length > 0) out.push({ ...g, variants });
  }
  return out;
}
