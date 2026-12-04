import Link from "next/link";

/** Título de una fila del inicio: nombre a la izquierda y "Ver todo →" a la derecha. Un solo estilo para todas las filas. */
export default function RowHeading({ title, href, linkLabel = "Ver todo", id }: { title: string; href?: string; linkLabel?: string; id?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <h2 id={id} className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h2>
      {href ? (
        <Link href={href} className="group inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-accent">
          {linkLabel}
          <span aria-hidden="true" className="transition group-hover:translate-x-1">→</span>
        </Link>
      ) : null}
    </div>
  );
}
