"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useFavorites } from "@/lib/favorites";
import { euOf } from "@/lib/sizes";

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
    <label className="flex shrink-0 flex-col gap-1 rounded-full border border-line bg-paper-raised px-4 py-2.5 sm:rounded-none sm:border-0 sm:bg-transparent sm:py-3">
      <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-muted sm:block">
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

export default function CatalogFilters({
  brands,
  sizes,
  showCondition = true,
  euSizes = false,
}: {
  brands: string[];
  sizes: string[];
  showCondition?: boolean;
  /** Calzado: muestra junto a cada talla US su equivalente EU (la numeración de Colombia). */
  euSizes?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const brand = searchParams.get("marca") ?? "";
  const size = searchParams.get("talla") ?? "";
  const price = searchParams.get("precio") ?? "";
  const condition = searchParams.get("estado") ?? "";
  const favActive = Boolean(searchParams.get("fav"));
  const favorites = useFavorites();

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    router.push(`${pathname}${params.toString() ? `?${params.toString()}` : ""}`, {
      scroll: false,
    });
  }

  const hasFilters = brand || size || price || condition || favActive;

  return (
    <div className="sticky top-16 z-30 -mx-4 mt-8 border-y border-line bg-paper-raised/95 backdrop-blur sm:static sm:mx-0 sm:overflow-hidden sm:rounded-lg sm:border sm:bg-paper-raised sm:backdrop-blur-none">
      <div
        className={`scrollbar-hide flex gap-2 overflow-x-auto px-4 py-3 sm:grid sm:gap-0 sm:divide-x sm:divide-line sm:overflow-visible sm:p-0 ${
          showCondition ? "sm:grid-cols-4" : "sm:grid-cols-3"
        }`}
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
            onClick={() => router.push(pathname, { scroll: false })}
            className="text-xs font-medium uppercase tracking-wide text-muted underline underline-offset-4 hover:text-ink"
          >
            Limpiar filtros
          </button>}
        </div>
      )}
    </div>
  );
}
