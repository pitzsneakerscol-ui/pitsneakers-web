import type { ProductGroup } from "@/types/product";
import { toCardGroup } from "@/lib/grouping";
import RowHeading from "@/components/RowHeading";
import { MiniRow } from "@/components/MiniCard";

const ROW = "mx-auto max-w-7xl px-4 pt-12 sm:px-6 sm:pt-16 lg:px-8";

/** Una fila de pares del inicio: título, "Ver todo" y una sola línea de tarjetas mínimas. */
export default function ProductRow({ title, href, groups, limit = 10 }: { title: string; href?: string; groups: ProductGroup[]; limit?: number }) {
  const list = groups.filter((g) => g.images.length > 0).slice(0, limit);
  if (list.length < 3) return null;
  return (
    <section aria-label={title} className={ROW}>
      <RowHeading title={title} href={href} />
      <MiniRow groups={list.map(toCardGroup)} />
    </section>
  );
}
