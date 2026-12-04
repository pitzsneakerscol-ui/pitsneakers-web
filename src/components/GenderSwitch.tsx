"use client";

import { useState } from "react";
import Link from "next/link";

export interface GenderTab {
  key: string;
  /** Texto del botón ("Mujer"). */
  label: string;
  title: string;
  eyebrow: string;
  href: string;
  /** La grilla de pares, ya armada en el servidor. */
  content: React.ReactNode;
}

/** Inicio: una sola sección con botones Mujer / Hombre; se ve una grilla a la vez en lugar de dos filas seguidas. */
export default function GenderSwitch({ tabs }: { tabs: GenderTab[] }) {
  const [at, setAt] = useState(tabs[0]?.key);
  const active = tabs.find((t) => t.key === at) ?? tabs[0];
  if (!active) return null;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">{active.eyebrow}</p>
          <h2 className="mt-3 font-display text-3xl tracking-wide sm:text-4xl">{active.title}</h2>
        </div>
        {tabs.length > 1 && (
          <div role="tablist" aria-label="Ver pares para" className="inline-flex rounded-full border border-line bg-paper p-1 text-sm font-semibold uppercase tracking-wide">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={t.key === active.key}
                onClick={() => setAt(t.key)}
                className={`rounded-full px-5 py-2.5 transition ${t.key === active.key ? "bg-ink text-white" : "text-muted hover:text-ink"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" hidden={t.key !== active.key} className="mt-10">
          {t.content}
        </div>
      ))}

      <div className="mt-8 text-center">
        <Link href={active.href} className="inline-block rounded-full border border-ink px-6 py-3 text-xs font-semibold uppercase tracking-wider text-ink transition hover:bg-ink hover:text-paper">
          Ver todos los pares para {active.label.toLowerCase()}
        </Link>
      </div>
    </div>
  );
}
