import { getAllGroups } from "@/lib/products";
import { GENDER_LABEL, GENDER_PATH, GENDER_RANGE, groupsForGender, type Gender } from "@/lib/gender";
import ProductGrid from "@/components/ProductGrid";
import GenderSwitch, { type GenderTab } from "@/components/GenderSwitch";

const PER_SECTION = 4;

/**
 * Inicio: pares para mujer y para hombre en una sola sección con botones (se ve una grilla a la vez). Cada grilla trae los
 * pares más recientes que hoy tienen tallas de esa sección; se arma sola con el inventario y un par no se repite en las dos.
 */
export default async function GenderShowcase() {
  const sneakers = (await getAllGroups()).filter((g) => g.category === "sneakers" && g.images.length > 0);
  const women = groupsForGender(sneakers, "mujer");
  const men = groupsForGender(sneakers, "hombre");
  const womenPick = women.slice(0, PER_SECTION);
  const shown = new Set(womenPick.map((g) => g.groupSlug));
  const menPick = men.filter((g) => !shown.has(g.groupSlug)).slice(0, PER_SECTION);

  const rows: { gender: Gender; total: number; pick: typeof women }[] = [
    { gender: "mujer", total: women.length, pick: womenPick },
    { gender: "hombre", total: men.length, pick: menPick },
  ];
  const tabs: GenderTab[] = rows
    .filter((r) => r.pick.length > 0)
    .map((r) => ({
      key: r.gender,
      label: GENDER_LABEL[r.gender],
      title: `Para ${GENDER_LABEL[r.gender].toLowerCase()}`,
      eyebrow: `${r.total} pares · ${GENDER_RANGE[r.gender]}`,
      href: GENDER_PATH[r.gender],
      content: <ProductGrid groups={r.pick} />,
    }));
  if (tabs.length === 0) return null;

  return (
    <section aria-label="Pares para mujer y para hombre" className="border-y border-line bg-paper-raised py-14 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <GenderSwitch tabs={tabs} />
      </div>
    </section>
  );
}
