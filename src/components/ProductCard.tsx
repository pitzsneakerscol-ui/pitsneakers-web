"use client";

import Link from "next/link";
import { CardGroup } from "@/types/product";
import { formatPrice } from "@/lib/format";
import { groupPriceRange, groupConditions, groupPromo } from "@/lib/grouping";
import ProductMedia from "@/components/ProductMedia";
import FavoriteButton from "@/components/FavoriteButton";
import QuickViewButton from "@/components/QuickView";
import { photoTile } from "@/lib/clean-look";

export default function ProductCard({ group, eager = false }: { group: CardGroup; eager?: boolean }) {
  const { min } = groupPriceRange(group);
  const conditions = groupConditions(group);
  const hasUsado = conditions.includes("usado");
  const hasNuevo = conditions.includes("nuevo");
  const multiVariant = group.variants.length > 1;
  const promo = groupPromo(group);

  return (
    <div className="group relative flex h-full flex-col">
      <div className="relative">
        {/* prefetch={false}: sin esto el navegador precarga cada par visible (decenas de llamadas al servidor) y compite con las fotos. */}
        <Link
          href={`/producto/${group.groupSlug}`}
          prefetch={false}
          className={`relative block aspect-square w-full overflow-hidden ${photoTile}`}
        >
          <ProductMedia product={group} thumb eager={eager} />
          {hasUsado && (
            <span className="absolute left-3 top-3 text-xs font-medium text-[#4a4a4a]">
              {hasNuevo ? "Nuevo y usado" : "Usado"}
            </span>
          )}
        </Link>
        <FavoriteButton slug={group.groupSlug} name={group.name} />
        <QuickViewButton slug={group.groupSlug} name={group.name} />
      </div>

      <Link href={`/producto/${group.groupSlug}`} prefetch={false} className="mt-3 flex min-w-0 flex-1 flex-col">
        <p className="truncate text-xs text-muted">{group.brand}</p>
        <h3 className="mt-0.5 line-clamp-2 text-sm font-medium leading-snug text-ink">{group.name}</h3>
        {group.colorway && <p className="mt-0.5 truncate text-xs text-muted">{group.colorway}</p>}
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold tabular-nums text-ink">
          {promo ? (
            <>
              <span className="text-accent">{formatPrice(promo.price)}</span>
              <span className="text-xs font-normal text-muted line-through">{formatPrice(promo.priceBefore)}</span>
            </>
          ) : multiVariant ? (
            `Desde ${formatPrice(min)}`
          ) : (
            formatPrice(min)
          )}
        </p>
      </Link>
    </div>
  );
}
