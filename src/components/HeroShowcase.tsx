"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";

export interface ShowcaseSlide {
  slug: string;
  name: string;
  brand: string;
  image: string;
  /** Precio ya escrito ("$ 1.270.000"). */
  price: string;
  /** Hay varias tallas o precios: se muestra "Desde". */
  from: boolean;
  /** Aviso real de inventario ("Quedan solo 2 pares"), si aplica. */
  note?: string;
}

/**
 * La vitrina de la portada: una tarjeta clara, apenas ladeada, con los pares destacados de verdad (foto, nombre, precio y botón).
 * Cambia sola cada 6 s: el par que llega entra deslizándose con un giro leve y el que sale se va con un fundido; se detiene con el mouse encima, al tocarla o si la persona pidió menos movimiento.
 * Los colores van escritos (no por variable) porque la tarjeta es clara tanto de día como en modo noche.
 */
export default function HeroShowcase({ slides }: { slides: ShowcaseSlide[] }) {
  const [at, setAt] = useState(0);
  const [pause, setPause] = useState(false);
  // Desde el primer cambio, el par que llega entra deslizándose (el primero no: ya está ahí al cargar).
  const [moved, setMoved] = useState(false);
  const total = slides.length;

  useEffect(() => {
    if (pause || total < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      if (document.hidden) return;
      setMoved(true);
      setAt((n) => (n + 1) % total);
    }, 6000);
    return () => clearInterval(id);
  }, [pause, total]);

  if (total === 0) return null;

  return (
    <div
      className="hero-card relative w-full"
      aria-roledescription="carrusel"
      aria-label="Pares destacados"
      onMouseEnter={() => setPause(true)}
      onMouseLeave={() => setPause(false)}
      onTouchStart={() => setPause(true)}
      onFocusCapture={() => setPause(true)}
      onBlurCapture={() => setPause(false)}
    >
      <div className="relative overflow-hidden rounded-[22px] bg-white shadow-[0_30px_60px_-25px_rgba(0,0,0,0.9)] ring-1 ring-white/10">
        <span className="absolute left-0 top-0 z-20 rounded-br-2xl bg-[#0a0a0a] px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-white">
          Destacado
        </span>

        {/* Todas las diapositivas ocupan la misma celda: la tarjeta mide lo que la más alta y el cambio es un fundido. */}
        <div className="grid">
          {slides.map((s, i) => {
            const on = i === at;
            return (
              <article
                key={s.slug}
                aria-hidden={!on || undefined}
                className={`col-start-1 row-start-1 flex flex-col transition-opacity duration-700 ${on ? "opacity-100" : "pointer-events-none opacity-0"}`}
              >
                <Link href={`/producto/${s.slug}`} prefetch={false} tabIndex={on ? undefined : -1} className="relative block aspect-[16/9] bg-[#ebe8e2] sm:aspect-[4/3]" aria-label={`Ver ${s.brand} ${s.name}`}>
                  <Image
                    src={s.image}
                    alt=""
                    fill
                    priority={i === 0}
                    sizes="(min-width: 640px) 420px, 340px"
                    className={`object-contain p-3 mix-blend-multiply sm:p-7 ${on ? `hero-shoe ${moved ? "hero-shoe-in" : ""}` : "hero-shoe-out"}`}
                  />
                </Link>
                <div className="flex flex-1 flex-col px-5 pb-5 pt-3.5 text-[#0a0a0a] sm:pt-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#6f6a62]">{s.brand}</p>
                  <h2 className="mt-1 line-clamp-1 font-display text-2xl leading-tight tracking-wide sm:line-clamp-2 sm:text-[1.7rem]">{s.name}</h2>
                  <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <p className="text-lg font-semibold tabular-nums">
                      {s.from ? <span className="mr-1 text-xs font-medium text-[#6f6a62]">Desde</span> : null}
                      {s.price}
                    </p>
                    {s.note ? <p className="text-xs font-semibold text-[#c84028]">{s.note}</p> : null}
                  </div>
                  <Link
                    href={`/producto/${s.slug}`}
                    prefetch={false}
                    tabIndex={on ? undefined : -1}
                    className="btn-buy mt-3.5 inline-flex w-full items-center justify-center rounded-full bg-[#c84028] px-5 py-3.5 text-xs font-semibold uppercase tracking-wide text-white sm:text-sm"
                  >
                    Ver este par
                    <span className="buy-arrow" aria-hidden="true">→</span>
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {total > 1 && (
        <div className="mt-3 flex items-center justify-center gap-2 sm:mt-4" role="tablist" aria-label="Elegir par destacado">
          {slides.map((s, i) => (
            <button
              key={s.slug}
              type="button"
              role="tab"
              aria-selected={i === at}
              aria-label={`Par destacado ${i + 1} de ${total}: ${s.name}`}
              onClick={() => {
                if (i !== at) setMoved(true);
                setAt(i);
                setPause(true);
              }}
              className={`h-2 rounded-full transition-all duration-300 ${i === at ? "w-7 bg-white" : "w-2 bg-white/35 hover:bg-white/60"}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
