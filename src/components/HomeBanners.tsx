"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import PlayMascot from "@/components/PlayMascot";

export interface BannerPair {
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

// Un color por banner de par: la foto se funde con el fondo (mix-blend-multiply).
const TONES = [
  { bg: "#2a6244", ink: "#f4efe0" },
  { bg: "#c84028", ink: "#fff4ea" },
  { bg: "#1f3a5f", ink: "#eef3fa" },
];

const SIDE = "relative z-10 flex flex-col justify-center py-9 pl-5 pr-2 sm:py-14 sm:pl-10 lg:pl-[max(2rem,calc((100vw-80rem)/2+2rem))]";
const KICKER = "text-[10px] font-semibold uppercase tracking-[0.25em] opacity-70 sm:text-xs";

/**
 * La entrada del inicio: banners a todo el ancho, cada uno con un solo mensaje, un botón y una imagen. El primero dice qué
 * es Pitsneakers (con Pit, que se puede tocar y lanzar); los siguientes muestran pares destacados de verdad.
 * Se desliza con el dedo, avanza solo cada 6 s (se detiene al tocarlo o con el mouse encima) y tiene puntos para elegir.
 */
export default function HomeBanners({ pairs }: { pairs: BannerPair[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [pause, setPause] = useState(false);
  const [calm, setCalm] = useState(false);
  const total = pairs.length + 1;

  useEffect(() => {
    const t = setTimeout(() => setCalm(window.matchMedia("(prefers-reduced-motion: reduce)").matches), 0);
    return () => clearTimeout(t);
  }, []);

  const goTo = useCallback((i: number) => {
    const el = box.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  }, []);

  const onScroll = () => {
    const el = box.current;
    if (!el || el.clientWidth === 0) return;
    setAt(Math.round(el.scrollLeft / el.clientWidth));
  };

  useEffect(() => {
    if (calm || pause || total < 2) return;
    const id = setInterval(() => {
      if (!document.hidden) goTo((at + 1) % total);
    }, 6000);
    return () => clearInterval(id);
  }, [at, calm, pause, total, goTo]);

  return (
    <section
      aria-roledescription="carrusel"
      aria-label="Pitsneakers y pares destacados"
      className="relative"
      onMouseEnter={() => setPause(true)}
      onMouseLeave={() => setPause(false)}
      onTouchStart={() => setPause(true)}
      onTouchEnd={() => setPause(false)}
      onFocusCapture={() => setPause(true)}
      onBlurCapture={() => setPause(false)}
    >
      <div ref={box} onScroll={onScroll} className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto scroll-smooth">
        {/* 1. Qué es Pitsneakers */}
        <article aria-hidden={at !== 0 || undefined} className="relative grid min-w-full snap-center grid-cols-[1.25fr_1fr] items-center overflow-hidden bg-[#0a0a0a] text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{ backgroundImage: "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)", backgroundSize: "56px 56px" }}
          />
          <div className={SIDE}>
            <p className={KICKER}>Bogotá, Colombia</p>
            <h1 className="mt-2 font-display text-[clamp(1.75rem,7.4vw,4.75rem)] leading-[0.95] tracking-wide sm:mt-4">
              SNEAKERS Y<br />STREETWEAR,<br /><span className="text-[#ee5a38]">VERIFICADOS</span><br />PAR A PAR.
            </h1>
            <p className="mt-3 hidden max-w-md text-base text-white/70 sm:block">Compra, vende e intercambia. Cada par pasa por revisión física antes de llegar a ti.</p>
            <Link href="/sneakers" className="btn-pop mt-4 w-fit rounded-full bg-white px-5 py-3 text-xs font-semibold uppercase tracking-wide text-[#0a0a0a] sm:mt-8 sm:px-8 sm:py-4 sm:text-sm">
              Ver catálogo
            </Link>
          </div>
          <div className="relative flex h-[250px] items-center justify-center sm:h-[400px] lg:h-[460px]">
            <PlayMascot quietOnMobile />
          </div>
        </article>

        {/* 2 en adelante: un par destacado por banner */}
        {pairs.map((s, i) => {
          const tone = TONES[i % TONES.length];
          const on = at === i + 1;
          return (
            <article key={s.slug} aria-hidden={!on || undefined} className="relative grid min-w-full snap-center grid-cols-[1.1fr_1fr] items-center overflow-hidden" style={{ background: tone.bg, color: tone.ink }}>
              <div className={SIDE}>
                <p className={KICKER}>Destacado · {s.brand}</p>
                <h2 className="mt-2 line-clamp-3 font-display text-[clamp(1.6rem,6.6vw,4.5rem)] leading-[0.98] tracking-wide sm:mt-4">{s.name}</h2>
                <p className="mt-2 text-sm font-semibold sm:mt-4 sm:text-lg">
                  {s.from ? "Desde " : ""}
                  {s.price}
                  {s.note ? <span className="font-normal opacity-80"> · {s.note}</span> : null}
                </p>
                <Link
                  href={`/producto/${s.slug}`}
                  prefetch={false}
                  tabIndex={on ? undefined : -1}
                  className="btn-pop mt-4 w-fit rounded-full bg-[#0a0a0a] px-5 py-3 text-xs font-semibold uppercase tracking-wide text-white sm:mt-8 sm:px-8 sm:py-4 sm:text-sm"
                >
                  Ver este par
                </Link>
              </div>
              <Link href={`/producto/${s.slug}`} prefetch={false} tabIndex={-1} aria-hidden="true" className="relative block h-[250px] sm:h-[400px] lg:h-[460px]">
                <Image src={s.image} alt="" fill sizes="50vw" className="object-contain p-3 mix-blend-multiply sm:p-8" />
              </Link>
            </article>
          );
        })}
      </div>

      {total > 1 && (
        <div className="absolute bottom-3 right-4 z-20 flex items-center gap-2 sm:bottom-5 sm:right-8" role="tablist" aria-label="Elegir banner">
          {Array.from({ length: total }, (_, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === at}
              aria-label={`Banner ${i + 1} de ${total}`}
              onClick={() => goTo(i)}
              className={`h-2 rounded-full transition-all duration-300 ${i === at ? "w-7 bg-white" : "w-2 bg-white/40 hover:bg-white/70"}`}
            />
          ))}
        </div>
      )}
      <div className="checker-strip" aria-hidden="true" />
    </section>
  );
}
