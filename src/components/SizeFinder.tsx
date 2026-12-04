import Link from "next/link";
import { getGroupsByCategory } from "@/lib/products";
import { groupSizes } from "@/lib/grouping";
import { EU, fmtSize, toMen } from "@/lib/sizes";

/**
 * "¿Qué talla eres?": una fila con las tallas que hoy tienen pares: la talla US en grande (así se publican los pares), su
 * equivalente colombiano (EU) debajo y cuántos modelos hay en cada una. Al tocar una, abre el catálogo ya filtrado por esa
 * talla. Se arma sola con el inventario.
 */
export default async function SizeFinder({ sub = false }: { /** Va dentro de la zona "¿Qué estás buscando?": sin marco propio y con rótulo pequeño. */ sub?: boolean } = {}) {
  const sneakers = await getGroupsByCategory("sneakers");
  const count = new Map<string, number>();
  for (const g of sneakers) {
    for (const s of groupSizes(g)) {
      // Solo tallas numéricas corrientes (las W y las de niño tienen su propia numeración y se ven en "Mujer").
      if (!/^\d+(\.\d)?$/.test(s.trim())) continue;
      const key = s.trim();
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  const sizes = [...count.entries()]
    .map(([us, n]) => ({ us, n, men: toMen(us) }))
    .filter((x): x is { us: string; n: number; men: number } => x.men !== null && EU[x.men] !== undefined)
    .sort((a, b) => a.men - b.men);
  if (sizes.length < 4) return null;

  return (
    <section aria-labelledby="talla-titulo" className={sub ? "" : "border-b border-line bg-paper-raised"}>
      <div className={sub ? "" : "mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-9 lg:px-8"}>
        {sub ? (
          <h3 id="talla-titulo" className="text-[11px] font-semibold uppercase tracking-[0.25em] text-muted">Por talla</h3>
        ) : (
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
            <h2 id="talla-titulo" className="font-display text-2xl tracking-wide sm:text-3xl">¿Qué talla eres?</h2>
            <p className="text-xs text-muted sm:text-sm">Toca tu talla y mira solo los pares que hay para ti.</p>
          </div>
        )}
        <ul className="no-scrollbar -mx-4 mt-3 flex snap-x scroll-pl-4 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:scroll-pl-0 sm:overflow-visible sm:px-0">
          {sizes.map((s) => (
            <li key={s.us} className="shrink-0 snap-start">
              <Link
                href={`/sneakers?talla=${encodeURIComponent(s.us)}`}
                prefetch={false}
                aria-label={`Talla ${fmtSize(s.men)} US, ${fmtSize(EU[s.men])} EU: ${s.n} ${s.n === 1 ? "modelo" : "modelos"}`}
                className="size-chip group flex min-w-[68px] flex-col items-center rounded-xl border border-line bg-paper px-3 py-2.5 transition hover:border-ink"
              >
                <span className="flex items-baseline gap-1 text-ink">
                  <span className="font-display text-[1.7rem] leading-none tracking-wide">{fmtSize(s.men)}</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider">US</span>
                </span>
                <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-muted">EU {fmtSize(EU[s.men])}</span>
                <span className="mt-1 text-[10px] text-muted group-hover:text-accent">{s.n} {s.n === 1 ? "par" : "pares"}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
