import type { ProductGroup } from "@/types/product";
import { modelStoryOf, styleCodeOf } from "@/lib/model-stories";

/**
 * "La historia de este par" en la ficha, justo debajo de la descripción: el año en grande, el nombre del modelo, un dato
 * comprobado y, al pie, quién lo diseñó y el código de estilo. Es lo mismo que se cuenta cada mañana en la comunidad.
 * Pensado primero para celular: una tarjeta de una sola columna que se lee de un vistazo.
 * Si del modelo no hay historia ni código de estilo, no sale nada.
 */
export default function ModelStory({ group, className = "" }: { group: ProductGroup; className?: string }) {
  const story = modelStoryOf(group);
  const code = styleCodeOf(group.variants.map((v) => v.description));
  const hasStory = Boolean(story && (story.since || story.fact));
  if (!hasStory && !code) return null;

  const rows: [string, string][] = [
    ...(story?.designer ? ([["Diseñado por", story.designer]] as [string, string][]) : []),
    ...(code ? ([["Código de estilo", code]] as [string, string][]) : []),
  ];

  return (
    <section aria-labelledby="historia-modelo" className={`overflow-hidden rounded-2xl border border-line bg-paper-raised ${className}`}>
      <div className="p-5">
        <h2 id="historia-modelo" className="text-xs font-semibold uppercase tracking-[0.25em] text-accent">
          {hasStory ? "La historia de este par" : "Ficha del par"}
        </h2>
        {hasStory ? (
          <>
            <div className="mt-3 flex items-end gap-3">
              {story?.since ? (
                <p className="shrink-0 font-display text-5xl leading-[0.85] tracking-wide text-ink">{story.since}</p>
              ) : null}
              <p className="min-w-0 pb-0.5 text-sm font-semibold leading-tight">
                {story?.since ? <span className="block text-[11px] font-normal uppercase tracking-[0.2em] text-muted">Desde</span> : null}
                {story!.name}
              </p>
            </div>
            {story?.fact ? <p className="mt-4 text-[15px] leading-relaxed text-ink">{story.fact}</p> : null}
          </>
        ) : null}
      </div>
      {rows.length > 0 ? (
        <dl className="divide-y divide-line border-t border-line px-5 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-2.5">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}
