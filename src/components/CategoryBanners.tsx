import Link from "next/link";
import Image from "next/image";
import { getAllGroups, getPromoGroups, isCollectible } from "@/lib/products";
import { groupPriceRange } from "@/lib/grouping";
import type { ProductGroup } from "@/types/product";
import { groupsForGender } from "@/lib/gender";
import RowHeading from "@/components/RowHeading";

/** La foto de portada de cada categoría: la pieza más valiosa con foto. */
function pickCover(groups: ProductGroup[]): ProductGroup | undefined {
  return groups
    .filter((g) => g.images.length > 0)
    .sort((x, y) => groupPriceRange(y).max - groupPriceRange(x).max)[0];
}

/** Explora por categoría: una fila que se desliza, cada categoría es un cuadro con su foto y el nombre debajo. */
export default async function CategoryBanners({ sub = false }: { /** Va dentro de la zona "¿Qué estás buscando?": sin marco propio y con rótulo pequeño. */ sub?: boolean } = {}) {
  const [all, promos] = await Promise.all([getAllGroups(), getPromoGroups()]);
  const collectibles = all.filter(isCollectible);
  // Mujer y Hombre: portadas distintas entre sí y de la de Calzado (si no, las tres mostrarían el mismo par).
  const shoeCover = pickCover(all.filter((g) => g.category === "sneakers"));
  const women = groupsForGender(all, "mujer").filter((g) => g.groupSlug !== shoeCover?.groupSlug);
  const womenCover = pickCover(women);
  const men = groupsForGender(all, "hombre").filter((g) => g.groupSlug !== shoeCover?.groupSlug && g.groupSlug !== womenCover?.groupSlug);
  const tiles = [
    { href: "/sneakers", label: "Calzado", cover: pickCover(all.filter((g) => g.category === "sneakers")) },
    { href: "/mujer", label: "Mujer", cover: pickCover(women) },
    { href: "/hombre", label: "Hombre", cover: pickCover(men) },
    { href: "/streetwear?tipo=ropa", label: "Ropa", cover: pickCover(all.filter((g) => g.subcategory === "ropa")) },
    { href: "/streetwear?tipo=accesorio", label: "Accesorios", cover: pickCover(all.filter((g) => g.subcategory === "accesorio")) },
    { href: "/coleccionables", label: "Coleccionables", cover: pickCover(collectibles) },
    { href: "/sale", label: "Ofertas", cover: pickCover(promos) },
    { href: "/lanzamientos", label: "Nuevos", cover: pickCover(all.slice(0, 12)) },
  ].filter((t) => t.cover);

  return (
    <section aria-label="Explora por categoría" className={sub ? "" : "mx-auto max-w-7xl px-4 pt-12 sm:px-6 sm:pt-16 lg:px-8"}>
      {sub ? <h3 className="text-[11px] font-semibold uppercase tracking-[0.25em] text-muted">Por categoría</h3> : <RowHeading title="Explora por categoría" href="/sneakers" linkLabel="Ver catálogo" />}
      <ul className={`no-scrollbar scroll-pl-4 sm:scroll-pl-0 -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:gap-4 sm:px-0 ${sub ? "mt-3" : "mt-5"}`}>
        {tiles.map((t) => (
          <li key={t.label} className="w-[104px] shrink-0 snap-start sm:w-[140px]">
            <Link href={t.href} prefetch={false} className="group block">
              <span className="relative block aspect-square w-full overflow-hidden rounded-lg bg-[#ebe8e2]">
                <Image
                  src={t.cover!.images[0]}
                  alt=""
                  fill
                  sizes="140px"
                  className="object-contain p-2 mix-blend-multiply transition duration-500 group-hover:scale-105"
                />
              </span>
              <span className="mt-2 block truncate text-center text-sm font-medium text-ink group-hover:text-accent">{t.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
