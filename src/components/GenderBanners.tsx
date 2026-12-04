import Image from "next/image";
import Link from "next/link";
import { getAllGroups } from "@/lib/products";
import { groupPriceRange } from "@/lib/grouping";
import { GENDER_LABEL, GENDER_PATH, GENDER_RANGE, groupsForGender, type Gender } from "@/lib/gender";
import { modelStoryOf } from "@/lib/model-stories";

// Fondos claros y fijos (iguales de día y en modo noche): la foto del par se funde con el fondo.
const TONE: Record<Gender, string> = { mujer: "#eadfd3", hombre: "#d9dde0" };

/**
 * Inicio: dos banners, "Para mujer" y "Para hombre", cada uno con un par de portada y cuántos pares hay hoy en esa sección.
 * Se arma solo con el inventario (la portada es el par más reciente con foto; no se repite en los dos).
 */
export default async function GenderBanners() {
  const sneakers = (await getAllGroups()).filter((g) => g.category === "sneakers" && g.images.length > 0);
  const women = groupsForGender(sneakers, "mujer");
  const men = groupsForGender(sneakers, "hombre");
  // Portadas: un par valioso suele tener buena foto. La de hombre es de otro modelo, para que los dos banners no se vean iguales.
  const byValue = (list: typeof women) => [...list].sort((a, b) => groupPriceRange(b).max - groupPriceRange(a).max);
  const womenCover = byValue(women)[Math.min(3, women.length - 1)];
  const womenModel = womenCover ? (modelStoryOf(womenCover)?.key ?? womenCover.groupSlug) : "";
  const menPool = byValue(men).filter((g) => (modelStoryOf(g)?.key ?? g.groupSlug) !== womenModel);
  const menCover = menPool[Math.min(3, menPool.length - 1)] ?? byValue(men).find((g) => g.groupSlug !== womenCover?.groupSlug);
  const rows = [
    { gender: "mujer" as Gender, total: women.length, cover: womenCover },
    { gender: "hombre" as Gender, total: men.length, cover: menCover },
  ].filter((r) => r.cover);
  if (rows.length === 0) return null;

  return (
    <section aria-label="Pares para mujer y para hombre" className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14 lg:px-8">
      <div className="grid gap-4 sm:grid-cols-2">
        {rows.map((r) => (
          <Link
            key={r.gender}
            href={GENDER_PATH[r.gender]}
            className="group relative grid min-h-[170px] grid-cols-[1.15fr_1fr] items-center overflow-hidden rounded-2xl text-[#0a0a0a] sm:min-h-[240px]"
            style={{ background: TONE[r.gender] }}
          >
            <div className="p-5 sm:p-8">
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] opacity-60 sm:text-xs">
                {r.total} pares · {GENDER_RANGE[r.gender]}
              </p>
              <h2 className="mt-2 font-display text-[clamp(1.9rem,6.5vw,3.4rem)] leading-none tracking-wide">Para {GENDER_LABEL[r.gender].toLowerCase()}</h2>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-4 sm:text-base">
                Ver pares <span aria-hidden="true" className="transition group-hover:translate-x-1">→</span>
              </span>
            </div>
            <div className="relative h-full min-h-[170px] sm:min-h-[240px]">
              <Image src={r.cover!.images[0]} alt="" fill sizes="(min-width: 640px) 25vw, 45vw" className="object-contain p-2 mix-blend-multiply transition duration-500 group-hover:scale-105 sm:p-5" />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
