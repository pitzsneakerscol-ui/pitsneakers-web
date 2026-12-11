import Link from "next/link";
import { siteConfig } from "@/config/site";
import PlayMascot from "@/components/PlayMascot";
import HeroShowcase, { type ShowcaseSlide } from "@/components/HeroShowcase";
import PointerTilt from "@/components/PointerTilt";

const HEADLINE = ["SNEAKERS", "Y", "STREETWEAR,", "VERIFICADOS", "PAR", "A", "PAR."];

/**
 * Portada. Con pares destacados, lo primero que se ve es un par de verdad: en celular va el titular, la vitrina con el par
 * (foto, precio y botón) y debajo el texto y los botones; en computador, el texto a la izquierda y la vitrina a la derecha.
 * Sin pares destacados queda como antes: la mascota grande y el texto.
 */
export default function Hero({ slides = [] }: { slides?: ShowcaseSlide[] }) {
  const showcase = slides.length > 0;
  return (
    <section className="relative overflow-hidden bg-ink text-white">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
          backgroundSize: "56px 56px",
        }}
      />

      <div className="relative mx-auto grid max-w-7xl gap-5 px-4 py-6 sm:gap-10 sm:px-6 sm:py-20 lg:grid-cols-[1.15fr_1fr] lg:gap-x-16 lg:gap-y-0 lg:px-8 lg:py-28">
        {/* Titular */}
        <div className={`${showcase ? "order-1" : "order-2"} lg:order-none lg:col-start-1 lg:row-start-1 lg:self-end`}>
          <p
            className="fade-up text-[11px] font-semibold uppercase tracking-[0.22em] text-white/50 sm:text-xs sm:tracking-[0.3em]"
            style={{ "--delay": "0ms" } as React.CSSProperties}
          >
            {siteConfig.city} · Compra, vende e intercambia
          </p>
          <h1 className="mt-3 max-w-3xl font-display text-5xl leading-[0.95] tracking-wide text-balance sm:mt-6 sm:text-7xl lg:text-8xl">
            {HEADLINE.map((word, i) => (
              <span key={i}>
                <span
                  className={`hero-word ${word === "VERIFICADOS" ? "hero-underline text-accent" : ""}`}
                  style={{ "--i": i } as React.CSSProperties}
                >
                  {word}
                </span>
                {i < HEADLINE.length - 1 ? " " : ""}
              </span>
            ))}
          </h1>
        </div>

        {/* Vitrina con el par destacado (o la mascota sola) */}
        <div className={`relative flex justify-center lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:items-center lg:justify-end ${showcase ? "order-2" : "order-1"}`}>
          <div
            className="glow-pulse pointer-events-none absolute h-40 w-40 rounded-full blur-3xl sm:h-80 sm:w-80"
            style={{
              background:
                "radial-gradient(circle, var(--color-accent) 0%, transparent 70%)",
            }}
          />
          {showcase ? (
            <div className="relative w-full max-w-[340px] pt-8 sm:max-w-[420px] sm:pt-12 lg:mr-14">
              <PointerTilt max={5}>
                <HeroShowcase slides={slides} />
              </PointerTilt>
              {/* Pit se asoma por la esquina de la vitrina: sigue siendo para jugar (tocar, arrastrar, lanzar). */}
              <div className="absolute -right-2 -top-3 z-30 sm:-right-16 sm:-top-4 lg:-right-20">
                <PlayMascot compact />
              </div>
            </div>
          ) : (
            <PlayMascot />
          )}
        </div>

        {/* Texto y botones */}
        <div className="order-3 lg:order-none lg:col-start-1 lg:row-start-2 lg:self-start">
          <p
            className="fade-up max-w-xl text-sm text-white/70 sm:text-lg lg:mt-6"
            style={{ "--delay": "700ms" } as React.CSSProperties}
          >
            Evolucionamos: de comunidad a la{" "}
            <strong className="font-semibold text-white">primera plataforma y marketplace de sneakers de Colombia</strong>.{" "}
            Cada par pasa por revisión física y autenticación antes de llegar a ti.
          </p>
          <div
            className="fade-up mt-6 flex gap-3 sm:mt-10"
            style={{ "--delay": "900ms" } as React.CSSProperties}
          >
            <Link
              href="/sneakers"
              className="btn-pop btn-shine inline-flex flex-1 items-center justify-center rounded-full bg-white px-4 py-3.5 text-xs font-semibold uppercase tracking-wide text-ink hover:bg-white/90 sm:flex-none sm:px-8 sm:py-4 sm:text-sm"
            >
              Ver catálogo
            </Link>
            <Link
              href="/verificacion"
              className="btn-pop inline-flex flex-1 items-center justify-center rounded-full border border-white/30 px-4 py-3.5 text-xs font-semibold uppercase tracking-wide text-white hover:border-accent hover:text-accent sm:flex-none sm:px-8 sm:py-4 sm:text-sm"
            >
              Cómo verificamos
            </Link>
          </div>
        </div>
      </div>
      <div className="checker-strip" aria-hidden="true">
        <div className="checker-run" />
      </div>
    </section>
  );
}
