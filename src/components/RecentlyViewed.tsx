"use client";

import { useEffect, useState } from "react";
import type { CardGroup } from "@/types/product";
import { pushRecent, readRecent } from "@/lib/recent";
import ProductCard from "@/components/ProductCard";

/**
 * "Vistos hace poco": una fila con los pares que la persona abrió antes en este mismo celular o computador, para que
 * retome donde iba. Con `track` (en la ficha de un par) además anota ese par como visto. No sale si no hay nada que mostrar.
 */
export default function RecentlyViewed({ track, title = "Vistos hace poco", className = "", silent = false }: { track?: string; title?: string; className?: string; /** Solo anota el par como visto, sin mostrar la fila. */ silent?: boolean }) {
  const [cards, setCards] = useState<CardGroup[]>([]);

  useEffect(() => {
    // Primero se lee lo que había (sin el par actual) y después se anota el actual.
    const slugs = readRecent().filter((s) => s !== track).slice(0, 8);
    if (track) pushRecent(track);
    if (slugs.length === 0 || silent) return;
    let live = true;
    fetch(`/api/vistos?s=${encodeURIComponent(slugs.join(","))}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d: CardGroup[]) => {
        if (live && Array.isArray(d)) setCards(d);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [track, silent]);

  if (silent || cards.length === 0) return null;

  return (
    <section aria-label={title} className={className}>
      <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">Retoma donde ibas</p>
      <h2 className="mt-3 font-display text-3xl tracking-wide sm:text-4xl">{title}</h2>
      <ul className="recent-row -mx-4 mt-8 flex snap-x scroll-pl-4 gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:scroll-pl-0 sm:px-0">
        {cards.map((g) => (
          <li key={g.groupSlug} className="w-[44vw] max-w-[220px] shrink-0 snap-start sm:w-[220px]">
            <ProductCard group={g} />
          </li>
        ))}
      </ul>
    </section>
  );
}
