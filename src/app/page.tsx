import Hero from "@/components/Hero";
import SectionHeading from "@/components/SectionHeading";
import ProductGrid from "@/components/ProductGrid";
import PromoSection from "@/components/PromoSection";
import GenderShowcase from "@/components/GenderShowcase";
import TrustSteps from "@/components/TrustSteps";
import CategoryBanners from "@/components/CategoryBanners";
import VipCallout from "@/components/VipCallout";
import ResellerSection from "@/components/ResellerSection";
import Testimonials from "@/components/Testimonials";
import CommunityStats from "@/components/CommunityStats";
import CTASection from "@/components/CTASection";
import type { ShowcaseSlide } from "@/components/HeroShowcase";
import TrendingCarousel, { type TrendingSlide } from "@/components/TrendingCarousel";
import { groupScarcity } from "@/lib/scarcity";
import ArrivalsCalendar from "@/components/ArrivalsCalendar";
import PopularBrands from "@/components/PopularBrands";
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

  // Vitrina de la portada: los tres primeros pares de Destacados que tienen foto, con su precio y su aviso real de inventario.
  const slides: ShowcaseSlide[] = featured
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

  // Banners de colores bajo la portada: los destacados que siguen (4.º al 6.º), para no repetir los tres de la vitrina.
  const withPhoto = featured.filter((g) => g.images.length > 0);
  const trending: TrendingSlide[] = (withPhoto.length > 3 ? withPhoto.slice(3, 6) : withPhoto.slice(0, 3)).map((g) => ({
    slug: g.groupSlug,
    name: g.name,
    brand: g.brand,
    image: g.images[0],
    price: formatPrice(groupPriceRange(g).min),
  }));

  return (
    <>
      {/* Nombre del sitio para Google (aparece arriba del resultado en vez de la dirección). */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(websiteJsonLd()) }} />
      <Hero slides={slides} />
      <TrendingCarousel slides={trending} />
      <PromoSection />
      <ArrivalsCalendar groups={arrivals} />
      <PopularBrands groups={allGroups} />

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
        <SectionHeading
          eyebrow="Selección Pitsneakers"
          title="Destacados"
          href="/lanzamientos"
          linkLabel="Ver lanzamientos"
        />
        <div className="mt-10">
          <ProductGrid groups={featured} />
        </div>
      </section>

      <Reveal><TrustSteps /></Reveal>
      <CategoryBanners />
      {/* Para mujer y para hombre: en la parte de abajo, como filas de pares (no como banners). */}
      <GenderShowcase />
      <Reveal><Testimonials /></Reveal>

      {/* Encargos y venta: con su título, para que no queden sueltos después de las reseñas. */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 sm:pb-24 lg:px-8">
        <SectionHeading eyebrow="Servicios Pitsneakers" title="Pide un par o vende los tuyos" />
        <Reveal className="mt-10 grid gap-6 lg:grid-cols-2">
          <VipCallout />
          <ResellerSection />
        </Reveal>
      </section>

      <Reveal><CommunityStats /></Reveal>
      <Reveal><CTASection pairs={chatPairs} /></Reveal>
    </>
  );
}
