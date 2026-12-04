import HomeBanners, { type BannerPair } from "@/components/HomeBanners";
import PromoSection from "@/components/PromoSection";
import RecentlyViewed from "@/components/RecentlyViewed";
import Testimonials from "@/components/Testimonials";
import CategoryBanners from "@/components/CategoryBanners";
import SizeFinder from "@/components/SizeFinder";
import GenderBanners from "@/components/GenderBanners";
import ProductRow from "@/components/ProductRow";
import { BrandChips, CommunityBand, ServiceLinks, TrustStrip } from "@/components/HomeExtras";
import { isDbConfigured } from "@/lib/db";
import { groupScarcity } from "@/lib/scarcity";
import { getAllGroups, getFeaturedGroups, getNewArrivalGroups } from "@/lib/products";
import { groupPriceRange } from "@/lib/grouping";
import { formatPrice } from "@/lib/format";
import { jsonLdString, websiteJsonLd } from "@/lib/seo";

export default async function Home() {
  const [featured, arrivals, allGroups] = await Promise.all([
    getFeaturedGroups(6),
    getNewArrivalGroups(12),
    getAllGroups(),
  ]);

  // Banners de entrada: los primeros pares de Destacados que tienen foto, con su precio y su aviso real de inventario.
  const slides: BannerPair[] = featured
    .filter((g) => g.images.length > 0)
    .slice(0, 3)
    .map((g) => {
      const range = groupPriceRange(g);
      const scarcity = groupScarcity(g);
      return {
        slug: g.groupSlug,
        name: g.name,
        brand: g.brand,
        image: g.images[0],
        price: formatPrice(range.min),
        from: range.max > range.min,
        ...(scarcity && scarcity.level !== "rare" ? { note: scarcity.text } : {}),
      };
    });

  return (
    <>
      {/* Nombre del sitio para Google (aparece arriba del resultado en vez de la dirección). */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(websiteJsonLd()) }} />
      {/* Entrada: banners de un solo mensaje (qué es Pitsneakers y dos pares destacados). */}
      <HomeBanners pairs={slides.slice(0, 2)} />

      {/* Por dónde entrar. */}
      <CategoryBanners />

      {/* Campaña con fecha (Black Friday, etc.), solo mientras corre. */}
      <PromoSection />

      {/* Lo nuevo: una fila, solo foto, nombre y precio. */}
      <ProductRow title="Recién llegados" href="/lanzamientos" groups={arrivals} />

      {/* Para mujer y para hombre. */}
      <GenderBanners />

      {/* Buscar por talla y por marca. */}
      <SizeFinder />
      <BrandChips groups={allGroups} />

      {/* Solo para quien ya estuvo mirando pares. */}
      <RecentlyViewed className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 sm:pt-16 lg:px-8" />

      {/* Confianza: la verificación en una franja y lo que dice la gente. */}
      <TrustStrip />
      <Testimonials />

      {/* Los dos servicios y la comunidad. */}
      <ServiceLinks sell={isDbConfigured()} />
      <CommunityBand />
    </>
  );
}
