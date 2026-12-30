"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { searchAdminPages } from "@/lib/admin-nav";

const SearchIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className={className} aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
);

/** Buscador del panel: lleva a cualquier pantalla o busca un pedido por par, cliente, celular o referencia. */
export default function AdminSearch() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(0);

  const pages = searchAdminPages(q).slice(0, q.trim() ? 6 : 30);
  const order = q.trim() ? { href: `/admin/pedidos?q=${encodeURIComponent(q.trim().slice(0, 80))}`, label: `Buscar “${q.trim()}” en los pedidos`, hint: "Par, cliente, celular, ciudad, referencia o guía" } : null;
  // Con algún número casi siempre se busca un pedido; con palabras, una pantalla.
  const options = order ? (/\d/.test(q) || pages.length === 0 ? [order, ...pages] : [...pages, order]) : pages;

  const open = () => {
    setQ("");
    setPick(0);
    dialog.current?.showModal();
  };
  const go = (href: string) => {
    dialog.current?.close();
    router.push(href);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!dialog.current?.open) dialog.current?.showModal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button type="button" onClick={open} className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-line bg-paper-raised px-4 text-left text-sm text-muted transition hover:border-ink lg:max-w-md">
        <SearchIcon className="h-4 w-4 shrink-0" />
        <span className="truncate">Buscar un pedido o una sección</span>
      </button>

      <dialog
        ref={dialog}
        aria-label="Buscar en el panel"
        onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
        className="mx-auto mt-[10vh] w-[min(94vw,36rem)] rounded-2xl border border-line bg-paper-raised p-0 text-ink backdrop:bg-black/70"
      >
        <div className="flex max-h-[75vh] flex-col">
          <div className="flex items-center gap-3 border-b border-line px-4">
            <SearchIcon className="h-5 w-5 shrink-0 text-muted" />
            <input
              autoFocus
              type="text"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPick(0); }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setPick((i) => Math.min(i + 1, options.length - 1)); }
                if (e.key === "ArrowUp") { e.preventDefault(); setPick((i) => Math.max(i - 1, 0)); }
                if (e.key === "Enter" && options[pick]) { e.preventDefault(); go(options[pick].href); }
              }}
              aria-label="Qué buscas"
              placeholder="Ej: Andrea, jordan 4, precios, guía…"
              autoComplete="off"
              enterKeyHint="go"
              className="min-w-0 flex-1 bg-transparent py-4 text-base outline-none placeholder:text-muted/60"
            />
            <button type="button" onClick={() => dialog.current?.close()} className="shrink-0 text-xs font-semibold text-muted hover:text-ink">Cerrar</button>
          </div>
          <ul className="overflow-y-auto p-2">
            {options.map((o, i) => (
              <li key={o.href}>
                <button type="button" onClick={() => go(o.href)} onMouseMove={() => setPick(i)} className={`block w-full rounded-xl px-3.5 py-2.5 text-left ${i === pick ? "bg-line" : ""}`}>
                  <span className="block text-sm font-semibold">{o.label}</span>
                  <span className="block text-xs text-muted">{o.hint}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}
