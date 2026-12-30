import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  getAllGroups,
  getFeaturedGroups,
  getGroupBySlug,
  getRelatedGroups,
} from "@/lib/products";
import ProductGallery from "@/components/ProductGallery";
import spins from "@/data/spins.json";
import ProductPurchasePanel from "@/components/ProductPurchasePanel";
import MetaTrack from "@/components/MetaTrack";
import { productParams } from "@/lib/meta-client";
import { groupPriceRange } from "@/lib/grouping";
import ProductGrid from "@/components/ProductGrid";
import SectionHeading from "@/components/SectionHeading";
import { isDbConfigured } from "@/lib/db";
import { isWompiConfigured, isWompiTest } from "@/lib/wompi";
import { loadLiveOverlay } from "@/lib/catalog-live";
import AdminProductEditor from "@/components/admin/AdminProductEditor";
import RecentlyViewed from "@/components/RecentlyViewed";
import { cleanLook } from "@/lib/clean-look";
import ModelStory from "@/components/ModelStory";
import { modelStoryOf } from "@/lib/model-stories";
import { siteConfig } from "@/config/site";
import { absoluteUrl, breadcrumbJsonLd, jsonLdString, productDescription, productJsonLd, productUrl } from "@/lib/seo";

export async function generateStaticParams() {
  const groups = await getAllGroups();
  return groups.map((group) => ({ slug: group.groupSlug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const group = await getGroupBySlug(slug);

  if (!group) {
    return { title: "Producto no encontrado" };
  }

  const title = `${group.brand} ${group.name}`.replace(/^(\S+) \1 /, "$1 ");
  const description = productDescription(group);
  const image = group.images[0] ? absoluteUrl(group.images[0]) : undefined;

  return {
    title,
    description,
    alternates: { canonical: productUrl(group.groupSlug) },
    openGraph: {
      title,
      description,
      type: "website",
      locale: "es_CO",
      siteName: siteConfig.name,
      url: productUrl(group.groupSlug),
      images: image ? [{ url: image, alt: title }] : undefined,
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, images: image ? [image] : undefined },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const group = await getGroupBySlug(slug);

  if (!group) {
    notFound();
  }

  const related = await getRelatedGroups(group);
  // Si entre los relacionados hay al menos dos del mismo modelo, la sección se llama "Otros colores de este modelo".
  const model = modelStoryOf(group);
  const sameModel = model ? related.filter((g) => modelStoryOf(g)?.key === model.key).length : 0;
  const { overrides, extras } = await loadLiveOverlay();
  const extraIds = new Set(extras.map((p) => p.id));
  // Destacados solo muestra sneakers con foto; si esta silueta no cumple, el editor avisa en vez de ofrecer el interruptor.
  const canFeature = group.category === "sneakers" && group.images.length > 0;
  const featured = canFeature && (await getFeaturedGroups(6)).some((g) => g.groupSlug === group.groupSlug);

  return (
    <div className={cleanLook}>
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 sm:py-12 lg:px-8 lg:pb-16">
      {/* Datos estructurados para Google: precio, disponibilidad, marca y fotos de este par. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString([productJsonLd(group), breadcrumbJsonLd(group)]) }} />
      {/* Píxel de Meta: alguien vio este par (sirve para el retargeting y el catálogo dinámico). */}
      <MetaTrack event="ViewContent" params={productParams({ slug: group.groupSlug, name: `${group.brand} ${group.name}`, value: groupPriceRange(group).min, category: group.category })} />
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-16">
        <ProductGallery group={group} spinCount={(spins as Record<string, number>)[group.groupSlug] ?? 0} />
        {/* La historia del par va dentro del panel, justo debajo de la descripción (solo con datos comprobados). */}
        <ProductPurchasePanel
          group={group}
          sticky
          payEnabled={isDbConfigured() && isWompiConfigured()}
          payTest={isWompiTest()}
          sellEnabled={isDbConfigured()}
          story={<ModelStory group={group} className="mt-6" />}
        />
      </div>

      <AdminProductEditor
        slug={group.groupSlug}
        featured={featured}
        canFeature={canFeature}
        variants={group.variants.map((v) => ({
          id: v.id,
          condition: v.condition,
          price: v.price,
          priceBefore: v.priceBefore && v.priceBefore > v.price ? v.priceBefore : 0,
          sizes: v.sizes,
          adjusted: overrides.has(v.id),
          extra: extraIds.has(v.id),
        }))}
      />

      {related.length > 0 && (
        <section className="mt-24">
          {sameModel >= 2 ? (
            <SectionHeading eyebrow={model?.name ?? "Mismo modelo"} title="Otros colores de este modelo" />
          ) : (
            <SectionHeading eyebrow="También te puede interesar" title="Similares" />
          )}
          <div className="mt-10">
            <ProductGrid groups={related} />
          </div>
        </section>
      )}

      {/* Anota este par como visto; la fila "Vistos hace poco" se muestra en el inicio. */}
      <RecentlyViewed track={group.groupSlug} silent />
    </div>
    </div>
  );
}
