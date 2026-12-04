import type { ProductGroup } from "@/types/product";
import { modelStoryOf, styleCodeOf } from "@/lib/model-stories";

/**
 * "La historia de este modelo" en la ficha del par: el año en grande, quién lo diseñó, un dato comprobado y la ficha técnica
 * (marca, modelo, código de estilo). Es lo mismo que se cuenta cada mañana en la comunidad, pero aquí queda para siempre.
 * Si del modelo no hay historia ni código de estilo, no sale nada.
 */
export default function ModelStory({ group, className = "" }: { group: ProductGroup; className?: string }) {
  const story = modelStoryOf(group);
  const code = styleCodeOf(group.variants.map((v) => v.description));
  const hasStory = Boolean(story && (story.since || story.fact));
  if (!hasStory && !code) return null;

  // El modelo y el año ya salen en grande a la izquierda: en la tabla van solo los datos que faltan.
  const rows: [string, string][] = [
    ["Marca", group.brand],
    ...(story?.designer ? ([["Diseñado por", story.designer]] as [string, string][]) : []),
    ...(code ? ([["Código de estilo", code]] as [string, string][]) : []),
  ];

  return (
    <section aria-labelledby="historia-modelo" className={`rounded-2xl border border-line bg-paper-raised ${className}`}>
      <div className="grid gap-6 p-5 sm:p-8 lg:grid-cols-[auto_1fr_1fr] lg:items-center lg:gap-10">
        {hasStory && story?.since ? (
          <p className="font-display leading-none tracking-wide text-accent">
            <span className="block text-[11px] font-sans font-semibold uppercase tracking-[0.3em] text-muted">Desde</span>
            <span className="mt-1 block text-6xl sm:text-7xl">{story.since}</span>
          </p>
        ) : null}
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">{hasStory ? "La historia de este modelo" : "Ficha del par"}</p>
          <h2 id="historia-modelo" className="mt-2 font-display text-2xl tracking-wide sm:text-3xl">{story?.name ?? `${group.brand} ${group.name}`}</h2>
          {story?.fact ? <p className="mt-2 max-w-md text-sm leading-relaxed text-muted sm:text-base">{story.fact}</p> : null}
        </div>
        <dl className="divide-y divide-line border-y border-line text-sm lg:border-y-0 lg:border-l lg:pl-10">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
