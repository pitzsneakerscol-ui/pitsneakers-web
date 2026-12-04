import HomeBanners, { type BannerPair } from "@/components/HomeBanners";
import PromoSection from "@/components/PromoSection";
import RecentlyViewed from "@/components/RecentlyViewed";
import TrustSteps from "@/components/TrustSteps";
import VipCallout from "@/components/VipCallout";
import ResellerSection from "@/components/ResellerSection";
import Testimonials from "@/components/Testimonials";
import CTASection from "@/components/CTASection";
import CategoryBanners from "@/components/CategoryBanners";
import SizeFinder from "@/components/SizeFinder";
import PopularBrands from "@/components/PopularBrands";
import GenderBanners from "@/components/GenderBanners";
import { groupScarcity } from "@/lib/scarcity";
import ArrivalsCalendar from "@/components/ArrivalsCalendar";
import Reveal from "@/components/Reveal";
import { getAllGroups, getFeaturedGroups, getNewArrivalGroups } from "@/lib/products";
import { groupPriceRange } from "@/lib/grouping";
import { formatPrice } from "@/lib/format";
import type { ChatPair } from "@/components/CTASection";
import { jsonLdString, websiteJsonLd } from "@/lib/seo";

export default async function Home() {
  const [featured, arrivals, allGroups] = await Promise.all([
    getFeaturedGroups(6),
    getNewArrivalGroups(12),
    getAllGroups(),
  ]);

  // Pares reales (de marcas distintas) que la tienda "sube" en el chat de la comunidad.
  const candidates = arrivals.filter((g) => g.category === "sneakers" && g.images.length > 0);
  const seenBrands = new Set<string>();
  const distinct = candidates.filter((g) => {
    if (seenBrands.has(g.brand)) return false;
    seenBrands.add(g.brand);
    return true;
  });
  const picked = [...distinct, ...candidates.filter((g) => !distinct.includes(g))];
  const chatPairs: ChatPair[] = picked.slice(0, 3).map((g) => {
    const cheapest = [...g.variants].sort((x, y) => x.price - y.price)[0];
    return {
      name: g.name,
      image: g.images[0],
      size: cheapest.sizes[0] ?? "única",
      price: formatPrice(groupPriceRange(g).min),
    };
  });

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

      {/* Fila: por dónde entrar. */}
      <CategoryBanners />

      {/* Campaña con fecha (Black Friday, etc.), solo mientras corre. */}
      <PromoSection />

      {/* Fila: lo nuevo. */}
      <ArrivalsCalendar groups={arrivals} />

      {/* Banners: para mujer y para hombre. */}
      <GenderBanners />

      {/* Filas: por talla y por marca. */}
      <SizeFinder />
      <PopularBrands groups={allGroups} />

      {/* Fila solo para quien ya estuvo mirando pares. */}
      <RecentlyViewed className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14 lg:px-8" />

      {/* Confianza: cómo verificamos y lo que dice la gente. */}
      <Reveal><TrustSteps /></Reveal>
      <Reveal><Testimonials /></Reveal>

      {/* Los dos servicios: encargos y vender con nosotros. */}
      <section className="mx-auto max-w-7xl px-4 pb-14 sm:px-6 sm:pb-20 lg:px-8">
        <Reveal className="grid gap-6 lg:grid-cols-2">
          <VipCallout />
          <ResellerSection />
        </Reveal>
      </section>

      {/* La comunidad. */}
      <Reveal><CTASection pairs={chatPairs} /></Reveal>
    </>
  );
}
