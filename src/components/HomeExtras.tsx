import Link from "next/link";
import type { ProductGroup } from "@/types/product";
import { siteConfig } from "@/config/site";
import RowHeading from "@/components/RowHeading";

const ROW = "mx-auto max-w-7xl px-4 pt-12 sm:px-6 sm:pt-16 lg:px-8";

/** Marcas: solo los nombres, en fichas. Las que tienen más modelos van primero. */
export function BrandChips({ groups }: { groups: ProductGroup[] }) {
  const count = new Map<string, { n: number; street: number }>();
  for (const g of groups) {
    if (!g.brand) continue;
    const c = count.get(g.brand) ?? { n: 0, street: 0 };
    count.set(g.brand, { n: c.n + 1, street: c.street + (g.category === "streetwear" ? 1 : 0) });
  }
  const brands = [...count.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 10);
  if (brands.length < 3) return null;
  return (
    <section aria-label="Marcas" className={ROW}>
      <RowHeading title="Marcas" />
      <ul className="no-scrollbar -mx-4 mt-5 flex snap-x scroll-pl-4 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:scroll-pl-0 sm:overflow-visible sm:px-0">
        {brands.map(([brand, c]) => (
          <li key={brand} className="shrink-0 snap-start">
            <Link
              href={`/${c.street > c.n / 2 ? "streetwear" : "sneakers"}?marca=${encodeURIComponent(brand)}`}
              prefetch={false}
              className="block rounded-full border border-line bg-paper-raised px-5 py-2.5 text-sm font-medium text-ink transition hover:border-ink"
            >
              {brand}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Confianza en una sola franja: los tres pasos de la verificación, en una línea cada uno. */
export function TrustStrip() {
  const steps = ["Revisión física a mano", "Autenticación contra referencias oficiales", "El par queda bajo nuestra custodia hasta entregártelo"];
  return (
    <section aria-label="Cómo verificamos cada par" className={ROW}>
      <RowHeading title="Cada par, verificado" href="/verificacion" linkLabel="Ver el proceso" />
      <ul className="mt-5 grid gap-3 sm:grid-cols-3 sm:gap-6">
        {steps.map((s) => (
          <li key={s} className="flex items-start gap-3 text-sm text-muted">
            <svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            {s}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Los dos servicios, en dos tarjetas de texto: pedir un par por encargo y vender con Pitsneakers. */
export function ServiceLinks({ sell }: { sell: boolean }) {
  const items = [
    { kicker: "¿No encuentras tu par?", title: "Pídelo por encargo", link: "Conocer el servicio", href: "/encargos" },
    ...(sell ? [{ kicker: "¿Tienes pares para vender?", title: "Vende con nosotros", link: "Crear mi cuenta gratis", href: "/revendedores" }] : []),
  ];
  return (
    <section aria-label="Servicios" className={ROW}>
      <div className={`grid gap-4 ${items.length > 1 ? "sm:grid-cols-2" : ""}`}>
        {items.map((it) => (
          <Link key={it.href} href={it.href} className="group block rounded-2xl border border-line bg-paper-raised p-6 transition hover:border-ink sm:p-8">
            <p className="text-sm text-muted">{it.kicker}</p>
            <h2 className="mt-1 font-display text-3xl tracking-wide sm:text-4xl">{it.title}</h2>
            <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accent">
              {it.link} <span aria-hidden="true" className="transition group-hover:translate-x-1">→</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Cierre de la página: la comunidad, en una franja con un mensaje y dos botones. */
export function CommunityBand() {
  const { whatsappMembers, instagramFollowers } = siteConfig.stats;
  return (
    <section aria-label="Comunidad Pitsneakers" className="mt-14 bg-[#0a0a0a] text-white sm:mt-20">
      <div className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 py-12 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-14 lg:px-8">
        <div>
          <h2 className="font-display text-3xl tracking-wide sm:text-4xl">Únete a la comunidad</h2>
          <p className="mt-2 text-sm text-white/65">
            {whatsappMembers} personas en WhatsApp y {instagramFollowers} en Instagram se enteran primero de cada par que llega.
          </p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <a href={siteConfig.whatsappCommunityUrl} target="_blank" rel="noopener noreferrer" className="rounded-full bg-[#25d366] px-6 py-3.5 text-center text-xs font-semibold uppercase tracking-wide text-white transition hover:brightness-110 sm:text-sm">
            Unirme al grupo
          </a>
          <a href={siteConfig.instagramUrl} target="_blank" rel="noopener noreferrer" className="rounded-full border border-white/30 px-6 py-3.5 text-center text-xs font-semibold uppercase tracking-wide text-white transition hover:border-white sm:text-sm">
            Seguir en Instagram
          </a>
        </div>
      </div>
    </section>
  );
}
