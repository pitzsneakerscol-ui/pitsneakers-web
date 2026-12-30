import { Suspense } from "react";
import { getGroupsByCategory } from "@/lib/products";
import { applyCatalogFilters, type CatalogSearchParams } from "@/lib/filters";
import { groupSizes } from "@/lib/grouping";
import { GENDER_LABEL, GENDER_RANGE, groupsForGender, type Gender } from "@/lib/gender";
import ProductGrid from "@/components/ProductGrid";
import CatalogFilters from "@/components/CatalogFilters";
import { cleanLook } from "@/lib/clean-look";
import CommunityNotice from "@/components/CommunityNotice";
import GenderTabs from "@/components/GenderTabs";

/** Página de calzado para mujer o para hombre: se arma sola con los pares que hoy tienen tallas de esa sección. */
export default async function GenderCatalog({ gender, searchParams }: { gender: Gender; searchParams: Promise<CatalogSearchParams> }) {
  const params = await searchParams;
  const all = groupsForGender(await getGroupsByCategory("sneakers"), gender);
  // Los filtros solo ofrecen las marcas y las tallas que hay en esta sección.
  const brands = Array.from(new Set(all.map((g) => g.brand))).sort();
  const sizes = Array.from(new Set(all.flatMap(groupSizes))).sort((a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b));
  const groups = applyCatalogFilters(all, params);

  return (
    <div className={cleanLook}>
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">Catálogo</p>
        <h1 className="mt-3 font-display text-4xl tracking-wide sm:text-5xl">Sneakers para {GENDER_LABEL[gender].toLowerCase()}</h1>
        <p className="mt-3 text-sm text-muted sm:text-base">
          {all.length} pares verificados con tallas de {GENDER_LABEL[gender].toLowerCase()} disponibles hoy: {GENDER_RANGE[gender]}
          {gender === "mujer" ? ", más las tallas W y de niño (Y)" : ""}. La lista se actualiza sola con el inventario.
        </p>
      </div>

      <GenderTabs current={gender} />

      <Suspense>
        <CatalogFilters total={groups.length} brands={brands} sizes={sizes} euSizes />
      </Suspense>

      <div className="mt-4">
        <ProductGrid groups={groups} />
      </div>

      <CommunityNotice />
    </div>
    </div>
  );
}
