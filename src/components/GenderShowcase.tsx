import { getAllGroups } from "@/lib/products";
import { GENDER_PATH, GENDER_RANGE, groupsForGender, type Gender } from "@/lib/gender";
import SectionHeading from "@/components/SectionHeading";
import ProductGrid from "@/components/ProductGrid";

const PER_SECTION = 4;

/**
 * Inicio: "Para mujer" y "Para hombre", cada una con los pares más recientes que hoy tienen tallas de esa sección.
 * Se arma sola con el inventario; un mismo par no se repite en las dos filas.
 */
export default async function GenderShowcase() {
  const sneakers = (await getAllGroups()).filter((g) => g.category === "sneakers" && g.images.length > 0);
  const women = groupsForGender(sneakers, "mujer");
  const men = groupsForGender(sneakers, "hombre");
  const womenPick = women.slice(0, PER_SECTION);
  const shown = new Set(womenPick.map((g) => g.groupSlug));
  const menPick = men.filter((g) => !shown.has(g.groupSlug)).slice(0, PER_SECTION);

  const rows: { gender: Gender; title: string; total: number; pick: typeof women }[] = [
    { gender: "mujer", title: "Para mujer", total: women.length, pick: womenPick },
    { gender: "hombre", title: "Para hombre", total: men.length, pick: menPick },
  ];
  const visible = rows.filter((r) => r.pick.length > 0);
  if (visible.length === 0) return null;

  return (
    <section aria-label="Pares para mujer y para hombre" className="border-y border-line bg-paper-raised py-16 sm:py-20">
      <div className="mx-auto max-w-7xl space-y-16 px-4 sm:px-6 lg:px-8">
        {visible.map((r) => (
          <div key={r.gender}>
            <SectionHeading eyebrow={`${r.total} pares · ${GENDER_RANGE[r.gender]}`} title={r.title} href={GENDER_PATH[r.gender]} linkLabel="Ver todos" />
            <div className="mt-10">
              <ProductGrid groups={r.pick} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
