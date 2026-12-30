"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { answerStockCheck } from "@/app/revendedores/confirmar/actions";
import { btnPrimary } from "@/components/reseller/ui";
import { formatPrice } from "@/lib/format";

interface Pair {
  id: number;
  name: string;
  size: string;
  price: number;
  image: string;
}

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${btnPrimary} w-full !py-4 !text-sm`}>
      {pending ? "Guardando…" : label}
    </button>
  );
}

/** Lista de pares del vendedor: toca los que ya no tiene y confirma el resto de una vez. */
export default function StockCheckForm({ token, pairs }: { token: string; pairs: Pair[] }) {
  const [gone, setGone] = useState<ReadonlySet<number>>(new Set());
  const n = gone.size;
  const left = pairs.length - n;
  const toggle = (id: number) =>
    setGone((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const label =
    n === 0 ? (left === 1 ? "Sí, sigue disponible" : "Todos siguen disponibles")
    : left === 0 ? "Ya no tengo ninguno"
    : `Quitar ${n} y confirmar ${left === 1 ? "el otro" : `los otros ${left}`}`;

  return (
    <form action={answerStockCheck}>
      <input type="hidden" name="token" value={token} />
      <ul className="divide-y divide-line rounded-xl border border-line bg-paper-raised">
        {pairs.map((p) => {
          const out = gone.has(p.id);
          return (
            <li key={p.id}>
              <label className="flex cursor-pointer items-center gap-3 p-3 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink">
                <input type="checkbox" name="gone" value={p.id} checked={out} onChange={() => toggle(p.id)} className="sr-only" />
                <span className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-paper ${out ? "opacity-40" : ""}`}>
                  {p.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.image} alt="" loading="lazy" className="h-full w-full object-contain" />
                  ) : null}
                </span>
                <span className={`min-w-0 flex-1 ${out ? "text-muted line-through" : ""}`}>
                  <span className="block text-sm font-semibold leading-snug">{p.name}</span>
                  <span className="block text-xs text-muted">
                    {[p.size && `Talla ${p.size}`, p.price > 0 && formatPrice(p.price)].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold ${out ? "border-accent bg-accent text-white" : "border-line text-muted"}`}>
                  {out ? "Ya no está" : "Ya lo vendí"}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="sticky bottom-4 z-10 mt-4">
        <Submit label={label} />
      </div>
    </form>
  );
}
