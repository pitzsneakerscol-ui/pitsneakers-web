"use client";

import { useState } from "react";

/** Un dato con su botón: se copia con un toque para pegarlo en Nequi o en el banco. */
export default function CopyValue({ label, value, show = value }: { label: string; value: string; show?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => undefined)}
      className="flex w-full items-center justify-between gap-3 rounded-lg border border-line bg-paper-raised px-3 py-2 text-left hover:border-ink"
    >
      <span className="min-w-0">
        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted">{label}</span>
        <span className="block select-all break-words font-semibold">{show}</span>
      </span>
      <span className="shrink-0 text-xs font-semibold uppercase text-muted">{copied ? "Copiado ✓" : "Copiar"}</span>
    </button>
  );
}
