import type { ProductGroup } from "@/types/product";
import SectionHeading from "@/components/SectionHeading";
import CategoryBanners from "@/components/CategoryBanners";
import SizeFinder from "@/components/SizeFinder";
import PopularBrands from "@/components/PopularBrands";

/**
 * "¿Qué estás buscando?": las tres formas de llegar a un par, juntas y en el mismo orden siempre: por categoría, por talla
 * y por marca. Antes estaban repartidas por toda la portada.
 */
export default function FindYourPair({ groups }: { groups: ProductGroup[] }) {
  return (
    <section aria-label="Encuentra tu par" className="border-b border-line bg-paper-raised">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <SectionHeading eyebrow="Encuentra tu par" title="¿Qué estás buscando?" href="/sneakers" linkLabel="Ver todo el catálogo" />
        <div className="mt-8 space-y-8">
          <CategoryBanners sub />
          <SizeFinder sub />
          <PopularBrands groups={groups} sub />
        </div>
      </div>
    </section>
  );
}
