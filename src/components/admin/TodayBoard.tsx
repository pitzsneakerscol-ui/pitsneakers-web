"use client";

import Link from "next/link";
import { useState } from "react";
import type { QueueSection } from "@/lib/today";
import { cardCls } from "@/components/reseller/ui";

/** "Hoy": un botón por cada tipo de pendiente con su número; al tocarlo se ve solo esa lista. */
export default function TodayBoard({ sections }: { sections: QueueSection[] }) {
  const [id, setId] = useState(sections[0]?.id ?? "");
  const s = sections.find((x) => x.id === id) ?? sections[0];
  if (!s) return <div className={`${cardCls} px-6 py-12 text-center text-muted`}>No tienes nada pendiente.</div>;

  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4" role="group" aria-label="Tipos de pendientes">
        {sections.map((x) => {
          const on = x.id === s.id;
          return (
            <button key={x.id} type="button" aria-pressed={on} onClick={() => setId(x.id)} className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left transition ${on ? "border-ink bg-line/60" : "border-line bg-paper-raised hover:border-muted"}`}>
              <span className="text-sm font-semibold leading-tight">{x.title}</span>
              <span className={`font-display text-3xl leading-none tracking-wide ${x.urgent ? "text-accent" : ""}`}>{x.count}</span>
            </button>
          );
        })}
      </div>

      <section aria-label={s.title} className={`${cardCls} mt-4 overflow-hidden`}>
        <ul className="divide-y divide-line/70">
          {s.items.map((it) => (
            <li key={it.key} className="flex items-center gap-2 pr-4 transition hover:bg-line/40">
              <Link href={it.href} className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3.5">
                <span className="min-w-0">
                  <span className="block break-words font-semibold">{it.title}</span>
                  <span className={`block break-words text-sm ${it.tone === "bad" ? "text-accent" : "text-muted"}`}>{it.detail}</span>
                </span>
                {it.action ? <span className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-semibold">{it.action}</span> : null}
              </Link>
              {it.whatsapp ? <a href={it.whatsapp} target="_blank" rel="noreferrer" className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">WhatsApp</a> : null}
            </li>
          ))}
        </ul>
        <Link href={s.href} className="block border-t border-line px-4 py-3 text-sm font-semibold text-accent hover:bg-line/40">
          {s.hrefLabel}{s.count > s.items.length ? ` (faltan ${s.count - s.items.length} por mostrar)` : ""}
        </Link>
      </section>
    </div>
  );
}
