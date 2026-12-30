import { Suspense, type CSSProperties } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { Cormorant_Garamond } from "next/font/google";
import { getLuxuryGroups } from "@/lib/products";
import { applyCatalogFilters, CatalogSearchParams } from "@/lib/filters";
import { groupPriceRange, groupSizes } from "@/lib/grouping";
import { BAG_STYLES, LUXURY_HOUSES, LUXURY_TYPES, bagStyle, luxuryHouse, luxuryType } from "@/lib/luxury";
import ProductGrid from "@/components/ProductGrid";
import CatalogFilters from "@/components/CatalogFilters";
import CommunityNotice from "@/components/CommunityNotice";
import { luxuryConfig } from "@/config/luxury";
import { buildGeneralWhatsAppLink } from "@/lib/whatsapp";

const serif = Cormorant_Garamond({
  variable: "--font-lujo",
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  style: ["normal", "italic"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Lujo",
  description:
    "Bolsos, billeteras, cinturones y accesorios de Louis Vuitton, Gucci, Dior, Hermès y más casas de moda, verificados. Compra en línea o por WhatsApp. Pitsneakers, Bogotá.",
};

/** Estilos propios de la sección (no tocan el resto de la tienda). */
const LUJO_CSS = `
.lujo{--serif:var(--font-lujo),"Cormorant Garamond",Georgia,serif;--champ:#ee5a38}
.lujo-hero{background:#000;border-bottom:1px solid var(--color-line)}
.lujo-crumbs{font-size:.66rem;letter-spacing:.24em;text-transform:uppercase;color:var(--color-muted)}
.lujo-label{font-size:.66rem;font-weight:500;letter-spacing:.42em;text-transform:uppercase;color:var(--champ)}
.lujo-title{font-family:var(--serif);font-weight:300;font-size:clamp(3.4rem,11vw,8.5rem);line-height:.95;letter-spacing:.01em;color:var(--color-ink);margin-top:1.4rem}
.lujo-logo{font-family:var(--font-anton),sans-serif;font-size:1.35rem;letter-spacing:.14em;color:var(--color-ink)}
.lujo-logo span{color:var(--champ)}
.lujo-rule{display:block;width:56px;height:1px;background:var(--champ);margin:2.2rem auto 0}
.lujo-lead{font-family:var(--serif);font-size:clamp(1.05rem,1.6vw,1.3rem);line-height:1.6;font-weight:400;color:#b7b1a5;max-width:34rem;margin:1.8rem auto 0}
.lujo-h2{font-family:var(--serif);font-weight:300;font-size:clamp(2rem,4.6vw,3.4rem);line-height:1.08;color:var(--color-ink);max-width:16ch;margin:1.2rem auto 0}
.lujo-in{animation:lujo-in 1.1s cubic-bezier(.2,.6,.2,1) both}
h1.lujo-in{animation-delay:.2s}.lujo-rule.lujo-in{animation-delay:.45s}p.lujo-lead.lujo-in{animation-delay:.55s}
.lujo-bar{border-bottom:1px solid var(--color-line);background:#070707}
.lujo-tab{position:relative;padding:1.25rem 0;font-size:.7rem;font-weight:500;letter-spacing:.3em;text-transform:uppercase;color:var(--color-muted);transition:color .35s;white-space:nowrap}
.lujo-tab sup{margin-left:.4em;font-size:.58rem;letter-spacing:0;color:var(--champ)}
.lujo-tab::after{content:"";position:absolute;left:0;right:.3em;bottom:-1px;height:1px;background:var(--color-ink);transform:scaleX(0);transform-origin:left;transition:transform .45s cubic-bezier(.2,.6,.2,1)}
.lujo-tab:hover,.lujo-tab.is-on{color:var(--color-ink)}
.lujo-tab:hover::after,.lujo-tab.is-on::after{transform:scaleX(1)}
.lujo-house{font-family:var(--serif);font-size:1.15rem;letter-spacing:.04em;color:var(--color-ink);white-space:nowrap;padding-bottom:.3rem;border-bottom:1px solid transparent}
.lujo-house.is-off{color:#6f6b63}
.lujo-house.is-on{border-color:var(--champ)}
.lujo-side{display:flex;align-items:baseline;justify-content:space-between;gap:1rem;font-family:var(--serif);font-size:1.12rem;letter-spacing:.02em;color:var(--color-ink);transition:color .3s,padding .35s}
.lujo-side small{font-family:var(--font-inter),sans-serif;font-size:.6rem;letter-spacing:.2em;text-transform:uppercase;color:#6f6b63}
.lujo-side.is-off{color:#77736b}
.lujo-side:hover{color:var(--champ);padding-left:.4rem}
.lujo-side.is-on{color:var(--champ);font-style:italic}
.lujo-chip{display:inline-flex;align-items:center;gap:.6rem;border:1px solid var(--color-line);padding:.4rem .8rem;font-size:.62rem;letter-spacing:.22em;text-transform:uppercase;color:var(--color-ink);transition:border-color .3s}
.lujo-chip:hover{border-color:var(--champ)}
.lujo-chip.is-plain{border-color:transparent;color:var(--color-muted);padding-left:0}
.lujo-sort{font-size:.64rem;letter-spacing:.22em;text-transform:uppercase;color:var(--color-muted);padding-bottom:.2rem;border-bottom:1px solid transparent;transition:color .3s,border-color .3s}
.lujo-sort:hover{color:var(--color-ink)}
.lujo-sort.is-on{color:var(--color-ink);border-color:var(--champ)}
.lujo-empty{text-align:center;padding:4.5rem 0 5rem;border-top:1px solid var(--color-line);border-bottom:1px solid var(--color-line)}
.lujo-btn{display:inline-flex;align-items:center;justify-content:center;min-width:15rem;padding:1.05rem 2rem;border:1px solid #5a554c;font-size:.66rem;font-weight:500;letter-spacing:.32em;text-transform:uppercase;color:var(--color-ink);transition:background .45s,color .45s,border-color .45s}
.lujo-btn:hover{border-color:var(--color-ink);background:var(--color-ink);color:#000}
.lujo-btn.is-solid{background:var(--champ);border-color:var(--champ);color:#fff}
.lujo-btn.is-solid:hover{background:transparent;border-color:var(--champ);color:var(--champ)}
.lujo-trust{display:grid;gap:2.5rem;margin-top:5rem;padding-top:3.5rem;border-top:1px solid var(--color-line);text-align:center}
@media(min-width:640px){.lujo-trust{grid-template-columns:repeat(3,1fr);gap:0}.lujo-trust>div{padding:0 2rem}.lujo-trust>div+div{border-left:1px solid var(--color-line)}}
.lujo-num{font-family:var(--serif);font-style:italic;font-size:1.1rem;color:var(--champ)}
.lujo-trust h3{margin-top:.9rem;font-size:.68rem;font-weight:500;letter-spacing:.3em;text-transform:uppercase;color:var(--color-ink)}
.lujo-trust p{margin:.9rem auto 0;max-width:22rem;font-family:var(--serif);font-size:1.08rem;line-height:1.55;color:#a9a398}
.lujo-trust a{color:var(--color-ink);border-bottom:1px solid var(--champ);padding-bottom:1px}
.lujo-grid .card-lift a.block{background:#f1eee8}
.lujo-grid .card-lift img{transition:transform 1.2s cubic-bezier(.2,.6,.2,1)}
.lujo-grid .card-lift h3{font-family:var(--serif);font-size:1.15rem;font-weight:400;letter-spacing:.01em}
.lujo-grid .card-lift p.truncate{letter-spacing:.24em;font-size:.6rem}
.lujo-grid .card-price{font-weight:400;letter-spacing:.06em}
.lujo-veil{position:relative;overflow:hidden;background:#000}
.lujo-veil-bg{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:space-around;padding:6vh 0;filter:blur(7px);opacity:.5;user-select:none;pointer-events:none}
.lujo-veil-row{display:flex;gap:4rem;width:max-content;white-space:nowrap;font-family:var(--serif);font-weight:300;font-size:clamp(3rem,9vw,7rem);line-height:1;color:#6d675c;animation:lujo-pan 90s linear infinite alternate}
.lujo-veil-row.r1{animation-direction:alternate-reverse;transform:translateX(-30%);color:#4f4a42}
.lujo-veil-row.r2{animation-duration:120s}
.lujo-veil-shade{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,.72) 0%,rgba(0,0,0,.9) 55%,#000 100%)}
.lujo-lock{width:34px;height:34px;margin-top:3rem;color:var(--champ);animation-delay:.1s}
@keyframes lujo-pan{from{transform:translateX(0)}to{transform:translateX(-35%)}}
@keyframes lujo-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.lujo-in,.lujo-veil-row{animation:none}}
`;

type LuxuryParams = CatalogSearchParams & { casa?: string; estilo?: string; orden?: string };

const SORTS = [
  { key: "", label: "Destacados" },
  { key: "nuevos", label: "Recién llegados" },
  { key: "menor", label: "Menor precio" },
  { key: "mayor", label: "Mayor precio" },
] as const;

type Selection = { casa?: string; tipo?: string; estilo?: string; orden?: string };

/** Enlace de la sección que conserva lo ya elegido (casa, tipo, estilo y orden) y cambia solo lo indicado. */
function hrefWith(current: Selection, change: { [K in keyof Selection]?: string | null }): string {
  const next = { ...current, ...change };
  const q = new URLSearchParams();
  for (const k of ["casa", "tipo", "estilo", "orden"] as const) if (next[k]) q.set(k, next[k]!);
  const s = q.toString();
  return s ? `/lujo?${s}` : "/lujo";
}

const LUJO_STYLE = {
  "--color-accent": "#ee5a38",
  "--color-paper": "#070707",
  "--color-paper-raised": "#0d0d0d",
  "--color-line": "#232220",
  "--color-ink": "#efe9de",
  "--color-muted": "#8f8a80",
} as CSSProperties;

/** Sección velada: deja ver que algo viene, sin mostrar piezas ni dejar entrar. */
function LujoVelado() {
  const wa = buildGeneralWhatsAppLink("Hola! Quiero acceso anticipado a la sección de Lujo de Pitsneakers.");
  return (
    <div className={`theme-dark lujo ${serif.variable} bg-paper text-ink`} style={LUJO_STYLE}>
      <style>{LUJO_CSS}</style>
      <section className="lujo-veil">
        {/* Fondo: nombres y siluetas desenfocados, solo decorativos (no son piezas reales). */}
        <div className="lujo-veil-bg" aria-hidden="true">
          {[0, 1, 2].map((row) => (
            <p key={row} className={`lujo-veil-row r${row}`}>
              {[...LUXURY_HOUSES.slice(row * 6), ...LUXURY_HOUSES.slice(0, row * 6)].map((h) => (
                <span key={h.name}>{h.name}</span>
              ))}
            </p>
          ))}
        </div>
        <div className="lujo-veil-shade" aria-hidden="true" />

        <div className="relative mx-auto flex min-h-[78vh] max-w-3xl flex-col items-center justify-center px-6 py-20 text-center">
          <p className="lujo-logo lujo-in">
            PIT<span>SNEAKERS</span>
          </p>
          <svg className="lujo-lock lujo-in" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true">
            <rect x="5" y="10.5" width="14" height="10" />
            <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
            <path d="M12 14.5v2.5" />
          </svg>
          <p className="lujo-label lujo-in mt-6">Acceso privado</p>
          <h1 className="lujo-title lujo-in">Lujo</h1>
          <span className="lujo-rule lujo-in" aria-hidden="true" />
          <p className="lujo-lead lujo-in">Algo se está preparando detrás de esta puerta. Todavía no está abierta al público.</p>
          <div className="lujo-in mt-10 flex flex-col items-center gap-4" style={{ animationDelay: ".7s" }}>
            <a href={wa} target="_blank" rel="noopener noreferrer" className="lujo-btn is-solid">
              Pedir acceso anticipado
            </a>
            <p className="lujo-crumbs">Los primeros en entrar serán los de la lista</p>
          </div>
        </div>
      </section>
    </div>
  );
}

export default async function LujoPage({ searchParams }: { searchParams: Promise<LuxuryParams> }) {
  if (luxuryConfig.locked) return <LujoVelado />;

  const params = await searchParams;
  const all = await getLuxuryGroups();

  const casa = LUXURY_HOUSES.find((h) => h.name === params.casa)?.name;
  const tipo = LUXURY_TYPES.find((t) => t.key === params.tipo)?.key;
  // El estilo solo aplica a los bolsos.
  const estilo = tipo === "bolso" ? BAG_STYLES.find((s) => s.key === params.estilo)?.key : undefined;
  const orden = SORTS.find((s) => s.key && s.key === params.orden)?.key;
  const current: Selection = { casa, tipo, estilo, orden };

  const ofHouse = casa ? all.filter((g) => luxuryHouse(g.brand) === casa) : all;
  const ofType = tipo ? ofHouse.filter((g) => luxuryType(g) === tipo) : ofHouse;
  const ofStyle = estilo ? ofType.filter((g) => bagStyle(g) === estilo) : ofType;
  // El tipo ya se aplicó aquí ("calzado" no es una subcategoría): al filtro general no se le pasa.
  const filtered = applyCatalogFilters(ofStyle, { ...params, tipo: undefined });
  const groups =
    orden === "menor"
      ? [...filtered].sort((a, b) => groupPriceRange(a).min - groupPriceRange(b).min)
      : orden === "mayor"
        ? [...filtered].sort((a, b) => groupPriceRange(b).max - groupPriceRange(a).max)
        : orden === "nuevos"
          ? [...filtered].sort((a, b) => new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime())
          : filtered;

  const brands = Array.from(new Set(ofStyle.map((g) => g.brand))).sort();
  const sizes = Array.from(new Set(ofStyle.flatMap((g) => groupSizes(g)))).sort((a, b) => parseFloat(a) - parseFloat(b));

  // Conteos: las casas se cuentan dentro del tipo elegido y los tipos dentro de la casa elegida.
  const inType = tipo ? all.filter((g) => luxuryType(g) === tipo) : all;
  const perHouse = new Map<string, number>();
  for (const g of inType) {
    const h = luxuryHouse(g.brand);
    if (h) perHouse.set(h, (perHouse.get(h) ?? 0) + 1);
  }
  // Primero las casas con piezas disponibles (de más a menos); las demás conservan su orden.
  const houses = [...LUXURY_HOUSES].sort((a, b) => (perHouse.get(b.name) ?? 0) - (perHouse.get(a.name) ?? 0));
  const perType = new Map<string, number>();
  for (const g of ofHouse) perType.set(luxuryType(g), (perType.get(luxuryType(g)) ?? 0) + 1);
  const perStyle = new Map<string, number>();
  for (const g of ofHouse) {
    const s = bagStyle(g);
    if (s) perStyle.set(s, (perStyle.get(s) ?? 0) + 1);
  }
  const styles = BAG_STYLES.filter((s) => (perStyle.get(s.key) ?? 0) > 0);

  const typeLabel = tipo ? LUXURY_TYPES.find((t) => t.key === tipo)!.label : undefined;
  const styleLabel = estilo ? BAG_STYLES.find((s) => s.key === estilo)!.label : undefined;
  const title = [casa, styleLabel ?? typeLabel].filter(Boolean).join(" · ") || "Lujo";
  const empty = all.length === 0;

  // Migas: Inicio / Lujo / casa / tipo / estilo.
  const crumbs: { label: string; href?: string }[] = [{ label: "Inicio", href: "/" }, { label: "Lujo", href: "/lujo" }];
  if (casa) crumbs.push({ label: casa, href: hrefWith({ casa, orden }, {}) });
  if (typeLabel) crumbs.push({ label: typeLabel, href: hrefWith({ casa, tipo, orden }, {}) });
  if (styleLabel) crumbs.push({ label: styleLabel });
  delete crumbs[crumbs.length - 1].href;

  const active = [
    casa && { label: casa, href: hrefWith(current, { casa: null }) },
    typeLabel && { label: typeLabel, href: hrefWith(current, { tipo: null, estilo: null }) },
    styleLabel && { label: styleLabel, href: hrefWith(current, { estilo: null }) },
  ].filter((x): x is { label: string; href: string } => Boolean(x));

  // Enlaces de texto, sin rellenos: el elegido se marca con una línea fina.
  const tab = (on: boolean) => `lujo-tab shrink-0 ${on ? "is-on" : ""}`;
  const side = (on: boolean) => `lujo-side ${on ? "is-on" : ""}`;
  const sideHead = "lujo-label";

  return (
    // Sección sobria, tipo casa de moda, con las señas de Pitsneakers: su logo y su rojo en líneas y detalles.
    <div className={`theme-dark lujo ${serif.variable} bg-paper text-ink`} style={LUJO_STYLE}>
      <style>{LUJO_CSS}</style>

      {/* Portada */}
      <header className="lujo-hero">
        <div className="mx-auto max-w-5xl px-6 pb-14 pt-8 text-center sm:pb-24 sm:pt-10">
          <nav aria-label="Ruta" className="lujo-crumbs">
            <ol className="flex flex-wrap items-center justify-center gap-2">
              {crumbs.map((c, i) => (
                <li key={`${c.label}-${i}`} className="flex items-center gap-2">
                  {i > 0 && <span aria-hidden="true">—</span>}
                  {c.href ? (
                    <Link href={c.href} className="hover:text-ink">
                      {c.label}
                    </Link>
                  ) : (
                    <span aria-current="page" className="text-ink">
                      {c.label}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
          <p className="lujo-logo lujo-in mt-14 sm:mt-20">
            PIT<span>SNEAKERS</span>
          </p>
          <h1 className="lujo-title lujo-in">{title}</h1>
          <span className="lujo-rule lujo-in" aria-hidden="true" />
          <p className="lujo-lead lujo-in">
            Bolsos, billeteras, cinturones y accesorios de las grandes casas de moda. Cada pieza pasa por nuestra verificación
            antes de llegar a tus manos.
          </p>
        </div>
      </header>

      {/* Tipo de pieza: una sola línea de enlaces */}
      <nav aria-label="Tipo de pieza" className="lujo-bar">
        <div className="no-scrollbar mx-auto flex max-w-7xl gap-8 overflow-x-auto px-6 sm:justify-center sm:gap-12 lg:px-8">
          <Link href={hrefWith(current, { tipo: null, estilo: null })} className={tab(!tipo)}>
            Todo
          </Link>
          {LUXURY_TYPES.map((t) => (
            <Link key={t.key} href={hrefWith(current, { tipo: t.key, estilo: null })} className={tab(tipo === t.key)}>
              {t.label}
              {(perType.get(t.key) ?? 0) > 0 && <sup>{perType.get(t.key)}</sup>}
            </Link>
          ))}
        </div>
      </nav>

      <div className="mx-auto max-w-7xl px-6 pb-16 pt-10 sm:pt-14 lg:px-8">
        {/* Celular y tableta: casas en una fila que se desliza */}
        <nav aria-label="Casas de moda" className="no-scrollbar -mx-6 mb-10 flex gap-7 overflow-x-auto px-6 lg:hidden">
          {houses.map((h) => {
            const count = perHouse.get(h.name) ?? 0;
            const on = casa === h.name;
            return (
              <Link
                key={h.name}
                href={count > 0 || on ? hrefWith(current, { casa: on ? null : h.name }) : "/encargos"}
                prefetch={false}
                className={`lujo-house shrink-0 ${on ? "is-on" : ""} ${count > 0 ? "" : "is-off"}`}
              >
                {h.name}
              </Link>
            );
          })}
        </nav>

        <div className="lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-16">
          {/* Escritorio: casas (y estilos de bolso) a la izquierda */}
          <aside aria-label="Filtros de la sección" className="hidden lg:block">
            <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pb-6 pr-1">
              {tipo === "bolso" && styles.length > 0 && (
                <>
                  <p className={sideHead}>Estilo</p>
                  <ul className="mb-10 mt-4 space-y-2.5">
                    {styles.map((s) => (
                      <li key={s.key}>
                        <Link href={hrefWith(current, { estilo: estilo === s.key ? null : s.key })} className={side(estilo === s.key)}>
                          <span>{s.label}</span>
                          <small>{perStyle.get(s.key)}</small>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <p className={sideHead}>Casas</p>
              <ul className="mt-4 space-y-2.5">
                {houses.map((h) => {
                  const count = perHouse.get(h.name) ?? 0;
                  const on = casa === h.name;
                  return (
                    <li key={h.name}>
                      <Link
                        href={count > 0 || on ? hrefWith(current, { casa: on ? null : h.name }) : "/encargos"}
                        prefetch={false}
                        className={`${side(on)} ${count > 0 ? "" : "is-off"}`}
                      >
                        <span>{h.name}</span>
                        <small>{count > 0 ? count : "encargo"}</small>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          </aside>

          <div className="min-w-0">
            {empty ? (
              <div className="lujo-empty">
                <p className="lujo-label">Muy pronto</p>
                <h2 className="lujo-h2">Las primeras piezas están por llegar</h2>
                <p className="lujo-lead">
                  ¿Buscas un bolso, una billetera o un cinturón en especial? Dinos cuál y lo conseguimos por ti. Si tienes una
                  pieza para vender, también la recibimos.
                </p>
                <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
                  <Link href="/encargos" className="lujo-btn is-solid">
                    Encargar una pieza
                  </Link>
                  <Link href="/revendedores" className="lujo-btn">
                    Vender la mía
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-b border-line pb-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <p className="lujo-label">
                      {groups.length} {groups.length === 1 ? "pieza" : "piezas"}
                    </p>
                    {active.map((a) => (
                      <Link key={a.label} href={a.href} aria-label={`Quitar ${a.label}`} className="lujo-chip">
                        {a.label} <span aria-hidden="true">×</span>
                      </Link>
                    ))}
                    {active.length > 1 && (
                      <Link href={hrefWith({ orden }, {})} className="lujo-chip is-plain">
                        Quitar todo
                      </Link>
                    )}
                  </div>
                  <nav aria-label="Ordenar" className="no-scrollbar flex items-center gap-6 overflow-x-auto">
                    {SORTS.map((s) => {
                      const on = (orden ?? "") === s.key;
                      return (
                        <Link
                          key={s.label}
                          href={hrefWith(current, { orden: s.key || null })}
                          aria-current={on ? "true" : undefined}
                          className={`lujo-sort shrink-0 ${on ? "is-on" : ""}`}
                        >
                          {s.label}
                        </Link>
                      );
                    })}
                  </nav>
                </div>

                <Suspense>
                  <CatalogFilters total={filtered.length} sort={false} brands={brands} sizes={sizes} />
                </Suspense>
                <div className="lujo-grid mt-6">
                  <ProductGrid groups={groups} emptyMessage="No encontramos piezas con esos filtros. Prueba ajustando la búsqueda." />
                </div>
              </>
            )}
          </div>
        </div>

        {/* Compra con confianza: lo mismo que ya prometemos en el resto de la tienda. */}
        <section aria-label="Compra con confianza" className="lujo-trust">
          <div>
            <span className="lujo-num">I</span>
            <h3>Verificada por nosotros</h3>
            <p>
              Revisamos cada pieza antes de entregarla. <Link href="/verificacion">Ver cómo verificamos</Link>
            </p>
          </div>
          <div>
            <span className="lujo-num">II</span>
            <h3>Precio claro</h3>
            <p>El precio que ves es el que pagas: la comisión ya está incluida.</p>
          </div>
          <div>
            <span className="lujo-num">III</span>
            <h3>Por encargo</h3>
            <p>
              ¿No está la que buscas? <Link href="/encargos">Pídela y la buscamos</Link>
            </p>
          </div>
        </section>

        <CommunityNotice />
      </div>
    </div>
  );
}
