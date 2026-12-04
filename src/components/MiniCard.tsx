import Link from "next/link";
import type { CardGroup } from "@/types/product";
import { formatPrice } from "@/lib/format";
import { groupPriceRange, groupPromo } from "@/lib/grouping";
import ProductMedia from "@/components/ProductMedia";

/** Tarjeta mínima para las filas del inicio: la foto, el nombre y el precio. Nada más. */
export default function MiniCard({ group }: { group: CardGroup }) {
  const promo = groupPromo(group);
  const { min } = groupPriceRange(group);
  return (
    <Link href={`/producto/${group.groupSlug}`} prefetch={false} className="group block">
      <span className="relative block aspect-square w-full overflow-hidden rounded-xl bg-[#ebe8e2]">
        <ProductMedia product={group} thumb sizes="190px" className="transition duration-500 group-hover:scale-[1.04]" />
      </span>
      <span className="mt-3 block truncate text-sm font-medium text-ink">{group.name}</span>
      <span className="mt-0.5 block text-sm text-muted">
        {group.variants.length > 1 ? "Desde " : ""}
        {formatPrice(promo ? promo.price : min)}
      </span>
    </Link>
  );
}

/** La fila que se desliza con el dedo, con las tarjetas mínimas. */
export function MiniRow({ groups }: { groups: CardGroup[] }) {
  return (
    <ul className="no-scrollbar -mx-4 mt-5 flex snap-x scroll-pl-4 gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:scroll-pl-0 sm:gap-4 sm:px-0">
      {groups.map((g) => (
        <li key={g.groupSlug} className="w-[40vw] max-w-[190px] shrink-0 snap-start sm:w-[190px]">
          <MiniCard group={g} />
        </li>
      ))}
    </ul>
  );
}
