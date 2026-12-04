import type { ProductGroup } from "@/types/product";
import { modelStoryOf, styleCodeOf } from "@/lib/model-stories";

/**
 * "La historia de este modelo" en la ficha del par, en una franja corta: el año, el nombre del modelo, un dato comprobado y,
 * en letra pequeña, quién lo diseñó y el código de estilo. Es lo mismo que se cuenta cada mañana en la comunidad.
 * Si del modelo no hay historia ni código de estilo, no sale nada.
 */
export default function ModelStory({ group, className = "" }: { group: ProductGroup; className?: string }) {
  const story = modelStoryOf(group);
  const code = styleCodeOf(group.variants.map((v) => v.description));
  const hasStory = Boolean(story && (story.since || story.fact));
  if (!hasStory && !code) return null;

  const meta = [story?.designer ? `Diseñado por ${story.designer}` : "", code ? `Código ${code}` : ""].filter(Boolean).join(" · ");

  return (
    <section aria-labelledby="historia-modelo" className={`flex items-center gap-4 border-y border-line py-5 sm:gap-6 ${className}`}>
      {hasStory && story?.since ? (
        <p className="shrink-0 font-display text-4xl leading-none tracking-wide text-accent sm:text-5xl">{story.since}</p>
      ) : null}
      <div className="min-w-0">
        <h2 id="historia-modelo" className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">
          {hasStory ? `La historia del ${story!.name}` : "Ficha del par"}
        </h2>
        {story?.fact ? <p className="mt-1 max-w-2xl text-sm leading-snug text-ink">{story.fact}</p> : null}
        {meta ? <p className="mt-1 text-xs text-muted">{meta}</p> : null}
      </div>
    </section>
  );
}
