"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useFavorites } from "@/lib/favorites";
import { euOf } from "@/lib/sizes";
import { CATALOG_SORTS } from "@/lib/filters";
import { buyBtn } from "@/lib/clean-look";

const PRICE_RANGES = [
  { value: "", label: "Todos los precios" },
  { value: "0-500000", label: "Menos de $500.000" },
  { value: "500000-1000000", label: "$500.000 – $1.000.000" },
  { value: "1000000-999999999", label: "Más de $1.000.000" },
];

function ChevronIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      className="h-3.5 w-3.5 shrink-0 text-muted"
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FilterField({
  label,
  value,
  onChange,
  ariaLabel,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 px-4 py-3">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
        {label}
      </span>
      <div className="flex items-center justify-between gap-2">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={ariaLabel}
          className="w-full appearance-none bg-transparent pr-1 text-sm font-medium text-ink focus:outline-none"
        >
          {children}
        </select>
        <ChevronIcon />
      </div>
    </label>
  );
}

const FILTER_KEYS = ["marca", "talla", "precio", "estado", "fav"];

/** Opción del panel de celular: una pastilla que se prende y se apaga. */
function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-11 rounded-md border px-3 py-2 text-sm font-medium leading-tight transition ${on ? "border-ink bg-ink text-white" : "border-line text-ink"}`}
    >
      {children}
    </button>
  );
}

function SheetSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-line px-5 py-5 last:border-b-0">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export default function CatalogFilters({
  brands,
  sizes,
  total,
  showCondition = true,
  euSizes = false,
  sort = true,
}: {
  brands: string[];
  sizes: string[];
  /** Cuántos pares quedan con lo elegido (lo cuenta el servidor). */
  total: number;
  showCondition?: boolean;
  /** Calzado: muestra junto a cada talla US su equivalente EU (la numeración de Colombia). */
  euSizes?: boolean;
  /** Lujo tiene su propio orden en la página: allí este no sale. */
  sort?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const favorites = useFavorites();
  const [pending, startTransition] = useTransition();
  const sheet = useRef<HTMLDialogElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  // Lo elegido en el panel se marca al instante, sin esperar a que el servidor devuelva la lista.
  const [draft, setDraft] = useState<string | null>(null);
  const changed = useRef(false);

  const params = new URLSearchParams(draft ?? searchParams.toString());
  const brand = params.get("marca") ?? "";
  const size = params.get("talla") ?? "";
  const price = params.get("precio") ?? "";
  const condition = params.get("estado") ?? "";
  const order = sort ? (params.get("orden") ?? "") : "";
  const favActive = Boolean(params.get("fav"));

  function go(next: URLSearchParams) {
    const query = next.toString();
    const url = `${pathname}${query ? `?${query}` : ""}`;
    const inSheet = draft !== null;
    if (inSheet) setDraft(query);
    // En el panel solo el primer cambio cuenta como página nueva: "atrás" devuelve a la lista de antes, no a cada toque.
    const replace = inSheet && changed.current;
    changed.current = true;
    startTransition(() => (replace ? router.replace(url, { scroll: false }) : router.push(url, { scroll: false })));
  }

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    go(next);
  }

  function clear() {
    const next = new URLSearchParams(params);
    for (const key of sort ? [...FILTER_KEYS, "orden"] : FILTER_KEYS) next.delete(key);
    go(next);
  }

  function openSheet() {
    changed.current = false;
    setDraft(searchParams.toString());
    document.documentElement.style.overflow = "hidden";
    sheet.current?.showModal();
  }

  // Se cierra con el botón, la X, tocando afuera o con "atrás" del teclado: todo pasa por aquí.
  function onSheetClose() {
    document.documentElement.style.overflow = "";
    setDraft(null);
    if (changed.current) anchor.current?.scrollIntoView({ block: "start" });
  }

  const euLabel = (s: string) => (euSizes ? euOf(s, { category: "sneakers" }) : null);
  const active = [
    ...(order ? [{ key: "orden", label: CATALOG_SORTS.find((o) => o.value === order)?.label ?? order }] : []),
    ...(size ? [{ key: "talla", label: `Talla ${size}` }] : []),
    ...(brand ? [{ key: "marca", label: brand }] : []),
    ...(price ? [{ key: "precio", label: PRICE_RANGES.find((r) => r.value === price)?.label ?? price }] : []),
    ...(condition ? [{ key: "estado", label: condition === "usado" ? "Usado" : "Nuevo" }] : []),
    ...(favActive ? [{ key: "fav", label: "Favoritos" }] : []),
  ];
  const hasFilters = active.length > 0;
  const columns = 3 + (showCondition ? 1 : 0) + (sort ? 1 : 0);
  const count = `${total} ${total === 1 ? "resultado" : "resultados"}`;

  return (
    <>
      <div ref={anchor} className="mt-8 scroll-mt-16" />

      {/* Celular: un solo botón que abre el panel con todo. */}
      <div className="sticky top-16 z-30 -mx-4 border-y border-line bg-paper-raised/95 backdrop-blur sm:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <button
            type="button"
            onClick={openSheet}
            aria-haspopup="dialog"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-md border border-ink/30 px-4 text-sm font-semibold text-ink"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
              <path d="M4 8h9m5 0h2M4 16h2m5 0h9" />
              <circle cx="15.5" cy="8" r="2.5" />
              <circle cx="8.5" cy="16" r="2.5" />
            </svg>
            {sort ? "Filtrar y ordenar" : "Filtrar"}
            {hasFilters && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-xs font-semibold text-white">{active.length}</span>
            )}
          </button>
          <p className="text-sm tabular-nums text-muted" aria-live="polite">{count}</p>
        </div>
        {hasFilters && (
          <div className="scrollbar-hide flex gap-2 overflow-x-auto px-4 pb-2.5">
            {active.map((a) => (
              <button
                key={a.key}
                type="button"
                onClick={() => updateParam(a.key, "")}
                aria-label={`Quitar ${a.label}`}
                className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-md bg-ink/5 px-3 text-sm text-ink"
              >
                {a.label}
                <span aria-hidden="true" className="text-muted">✕</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <dialog
        ref={sheet}
        onClose={onSheetClose}
        onClick={(e) => e.target === e.currentTarget && sheet.current?.close()}
        aria-labelledby="filtros-titulo"
        className="quickview-panel fixed inset-x-0 bottom-0 top-auto m-0 max-h-[88dvh] w-full max-w-none flex-col overflow-hidden rounded-t-2xl bg-paper-raised p-0 text-ink backdrop:bg-black/50 open:flex"
      >
        <div className="flex items-center justify-between border-b border-line py-2 pl-5 pr-2">
          <h2 id="filtros-titulo" className="text-base font-semibold">{sort ? "Filtrar y ordenar" : "Filtrar"}</h2>
          <button type="button" onClick={() => sheet.current?.close()} aria-label="Cerrar" className="flex h-11 w-11 items-center justify-center text-ink">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {sort && (
            <SheetSection title="Ordenar por">
              <div className="grid grid-cols-2 gap-2">
                {CATALOG_SORTS.map((o) => (
                  <Choice key={o.value} on={order === o.value} onClick={() => updateParam("orden", o.value)}>{o.label}</Choice>
                ))}
              </div>
            </SheetSection>
          )}
          {sizes.length > 0 && (
            <SheetSection title={euSizes ? "Talla US" : "Talla"}>
              <div className="grid grid-cols-4 gap-2">
                {sizes.map((s) => (
                  <Choice key={s} on={size === s} onClick={() => updateParam("talla", size === s ? "" : s)}>
                    {s}
                    {euLabel(s) && <span className={`block text-xs font-normal ${size === s ? "text-white/70" : "text-muted"}`}>EU {euLabel(s)}</span>}
                  </Choice>
                ))}
              </div>
            </SheetSection>
          )}
          <SheetSection title="Marca">
            <div className="flex flex-wrap gap-2">
              {brands.map((b) => (
                <Choice key={b} on={brand === b} onClick={() => updateParam("marca", brand === b ? "" : b)}>{b}</Choice>
              ))}
            </div>
          </SheetSection>
          <SheetSection title="Precio">
            <div className="grid grid-cols-1 gap-2">
              {PRICE_RANGES.map((r) => (
                <Choice key={r.value} on={price === r.value} onClick={() => updateParam("precio", r.value)}>{r.label}</Choice>
              ))}
            </div>
          </SheetSection>
          {showCondition && (
            <SheetSection title="Estado">
              <div className="grid grid-cols-3 gap-2">
                <Choice on={!condition} onClick={() => updateParam("estado", "")}>Todos</Choice>
                <Choice on={condition === "nuevo"} onClick={() => updateParam("estado", "nuevo")}>Nuevo</Choice>
                <Choice on={condition === "usado"} onClick={() => updateParam("estado", "usado")}>Usado</Choice>
              </div>
            </SheetSection>
          )}
          {(favActive || favorites.length > 0) && (
            <SheetSection title="Favoritos">
              <Choice on={favActive} onClick={() => updateParam("fav", favActive ? "" : favorites.join(","))}>
                ♥ Solo mis favoritos{favorites.length > 0 ? ` (${favorites.length})` : ""}
              </Choice>
            </SheetSection>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-line px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          {hasFilters && (
            <button type="button" onClick={clear} className="min-h-11 shrink-0 px-1 text-sm text-muted underline underline-offset-4">Limpiar</button>
          )}
          <button type="button" onClick={() => sheet.current?.close()} className={buyBtn}>
            {pending ? "Buscando…" : `Ver ${count}`}
          </button>
        </div>
      </dialog>

      {/* Computador: la fila de siempre, ahora también con el orden. */}
      <div className="hidden overflow-hidden rounded-lg border border-line bg-paper-raised sm:block">
      <div
        className="grid divide-x divide-line"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        <FilterField
          label="Marca"
          value={brand}
          onChange={(v) => updateParam("marca", v)}
          ariaLabel="Filtrar por marca"
        >
          <option value="">Todas las marcas</option>
          {brands.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </FilterField>

        <FilterField
          label="Talla"
          value={size}
          onChange={(v) => updateParam("talla", v)}
          ariaLabel="Filtrar por talla"
        >
          <option value="">Todas las tallas</option>
          {sizes.map((s) => {
            const eu = euSizes ? euOf(s, { category: "sneakers" }) : null;
            return (
              <option key={s} value={s}>
                Talla {s}
                {eu ? ` · EU ${eu}` : ""}
              </option>
            );
          })}
        </FilterField>

        <FilterField
          label="Precio"
          value={price}
          onChange={(v) => updateParam("precio", v)}
          ariaLabel="Filtrar por precio"
        >
          {PRICE_RANGES.map((range) => (
            <option key={range.value} value={range.value}>
              {range.label}
            </option>
          ))}
        </FilterField>

        {showCondition && (
          <FilterField
            label="Estado"
            value={condition}
            onChange={(v) => updateParam("estado", v)}
            ariaLabel="Filtrar por estado"
          >
            <option value="">Nuevo y usado</option>
            <option value="nuevo">Nuevo</option>
            <option value="usado">Usado</option>
          </FilterField>
        )}

        {sort && (
          <FilterField label="Ordenar" value={order} onChange={(v) => updateParam("orden", v)} ariaLabel="Ordenar los pares">
            {CATALOG_SORTS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </FilterField>
        )}
      </div>

      {(hasFilters || favorites.length > 0) && (
        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 sm:py-2.5">
          <button
            type="button"
            aria-pressed={favActive}
            onClick={() => updateParam("fav", favActive ? "" : favorites.join(","))}
            disabled={!favActive && favorites.length === 0}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${favActive ? "bg-accent text-white" : "border border-line text-ink hover:border-ink"}`}
          >
            <span aria-hidden="true">♥</span> Favoritos{favorites.length > 0 ? ` (${favorites.length})` : ""}
          </button>
          {hasFilters && <button
            type="button"
            onClick={clear}
            className="text-xs font-medium uppercase tracking-wide text-muted underline underline-offset-4 hover:text-ink"
          >
            Limpiar filtros
          </button>}
        </div>
      )}
    </div>
    </>
  );
}
