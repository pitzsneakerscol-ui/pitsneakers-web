import { Suspense } from "react";
import type { Metadata } from "next";
import { getGroupsByCategory, getBrands, getSizes } from "@/lib/products";
import { applyCatalogFilters, CatalogSearchParams } from "@/lib/filters";
import ProductGrid from "@/components/ProductGrid";
import CatalogFilters from "@/components/CatalogFilters";
import { cleanLook } from "@/lib/clean-look";
import CommunityNotice from "@/components/CommunityNotice";
import GenderTabs from "@/components/GenderTabs";

export const metadata: Metadata = {
  title: "Sneakers",
  description:
    "Nike, Jordan, Adidas y New Balance verificados por nuestro equipo. Compra en línea o haz tu oferta desde el 70 %. Pitsneakers, Bogotá.",
};

export default async function SneakersPage({
  searchParams,
}: {
  searchParams: Promise<CatalogSearchParams>;
}) {
  const params = await searchParams;
  const [allSneakers, brands, sizes] = await Promise.all([
    getGroupsByCategory("sneakers"),
    getBrands("sneakers"),
    getSizes("sneakers"),
  ]);
  const groups = applyCatalogFilters(allSneakers, params);

  return (
    <div className={cleanLook}>
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">
          Catálogo
        </p>
        <h1 className="mt-3 font-display text-4xl tracking-wide sm:text-5xl">
          Sneakers
        </h1>
        <p className="mt-3 text-sm text-muted sm:text-base">
          Todos los pares pasan por revisión física y autenticación antes de
          publicarse. Nuevo y usado, disponibles en consignación.
        </p>
      </div>

      <GenderTabs current="todos" />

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
