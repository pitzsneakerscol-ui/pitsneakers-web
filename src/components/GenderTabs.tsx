import Link from "next/link";
import { GENDER_LABEL, GENDER_PATH, type Gender } from "@/lib/gender";

/** Selector del catálogo de calzado: todos los pares, o solo los que tienen tallas de mujer o de hombre. */
export default function GenderTabs({ current }: { current: Gender | "todos" }) {
  const tabs: { key: Gender | "todos"; href: string; label: string }[] = [
    { key: "todos", href: "/sneakers", label: "Todos" },
    { key: "mujer", href: GENDER_PATH.mujer, label: GENDER_LABEL.mujer },
    { key: "hombre", href: GENDER_PATH.hombre, label: GENDER_LABEL.hombre },
  ];
  return (
    <nav aria-label="Ver pares para" className="mt-6 inline-flex rounded-full border border-line bg-paper-raised p-1 text-sm font-semibold uppercase tracking-wide">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === current ? "page" : undefined}
          className={`rounded-full px-4 py-2.5 transition ${t.key === current ? "bg-ink text-white" : "text-muted hover:text-ink"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
