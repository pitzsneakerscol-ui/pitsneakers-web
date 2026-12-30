"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logout } from "@/app/revendedores/actions";
import { BoxIcon, HomeIcon, MoreIcon, OutIcon, TagIcon, UserIcon, svg, type IconProps } from "@/components/reseller/ResellerShell";
import { ADMIN_GROUPS, adminPageOf, type AdminGroup, type BadgeKey } from "@/lib/admin-nav";
import AdminSearch from "@/components/admin/AdminSearch";

const UsersIcon = svg(<><circle cx="9" cy="8" r="3.2" /><path d="M2.5 19c.8-3.3 3.2-5 6.5-5s5.7 1.7 6.5 5" /><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.2c1.8.5 3 2 3.5 4.8" /></>);
const ReceiptIcon = svg(<><path d="M5 3.5h14v17l-2.3-1.6-2.3 1.6-2.4-1.6-2.4 1.6-2.3-1.6L5 20.5v-17Z" /><path d="M8.5 8.5h7M8.5 12h7" /></>);

const ICONS: Record<AdminGroup["id"], (p: IconProps) => React.JSX.Element> = {
  hoy: HomeIcon,
  pedidos: ReceiptIcon,
  pares: BoxIcon,
  vendedores: UserIcon,
  clientes: UsersIcon,
  promos: TagIcon,
};
/** Los que caben en la barra de abajo del celular; el resto está en "Más". */
const BAR = ADMIN_GROUPS.slice(0, 4);

function Badge({ n, className = "" }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span className={`rsh-badge inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold leading-none text-white ${className}`}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** Panel del dueño: seis grupos en el menú, las pantallas de cada grupo como pestañas y un buscador para llegar a todo. */
export default function AdminShell({ pending, reviewsPending = 0, usedPending = 0, todayCount = 0, verifPending = 0, children }: { pending: number; reviewsPending?: number; usedPending?: number; todayCount?: number; verifPending?: number; children: React.ReactNode }) {
  const pathname = usePathname();
  const [more, setMore] = useState(false);
  const tabs = useRef<HTMLElement>(null);
  const page = adminPageOf(pathname);
  const group = page?.group;
  const counts: Record<BadgeKey, number> = { today: todayCount, verif: verifPending, questions: pending, used: usedPending, reviews: reviewsPending };
  const groupCount = (g: AdminGroup) => g.pages.reduce((n, p) => n + (p.badge ? counts[p.badge] : 0), 0);

  useEffect(() => {
    // En el celular las pestañas no caben todas: se corre la fila hasta la activa.
    const nav = tabs.current;
    const on = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (nav && on) nav.scrollLeft = on.offsetLeft - nav.clientWidth / 2 + on.clientWidth / 2;
    const t = setTimeout(() => setMore(false), 0);
    return () => clearTimeout(t);
  }, [pathname]);

  return (
    <div className="theme-admin min-h-screen lg:flex">
      <aside className="hidden border-r border-line bg-paper-raised lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-56 lg:shrink-0 lg:flex-col lg:px-4 lg:py-6">
        <Link href="/" className="px-2 font-display text-2xl tracking-wide">
          PIT<span className="text-accent">SNEAKERS</span>
        </Link>
        <nav className="mt-8 flex flex-1 flex-col gap-1.5 overflow-y-auto" aria-label="Administración">
          {ADMIN_GROUPS.map((g) => {
            const Icon = ICONS[g.id];
            const on = group?.id === g.id;
            return (
              <Link key={g.id} href={g.pages[0].href} aria-current={on ? "true" : undefined} className={`flex items-center gap-3 rounded-xl px-3.5 py-3 text-[15px] font-semibold transition ${on ? "bg-paper text-accent" : "text-muted hover:bg-paper hover:text-ink"}`}>
                <Icon className="h-5 w-5 shrink-0" />
                {g.label}
                <Badge n={groupCount(g)} className="ml-auto" />
              </Link>
            );
          })}
        </nav>
        <div className="mt-4 space-y-1 border-t border-line pt-4 text-sm font-semibold text-muted">
          <Link href="/revendedores/panel" className="block rounded-lg px-3.5 py-2 hover:text-ink">Ver como vendedor</Link>
          <form action={logout}>
            <button type="submit" className="flex w-full items-center gap-2 rounded-lg px-3.5 py-2 text-left hover:text-ink"><OutIcon className="h-4 w-4" /> Salir</button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-paper-raised/95 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
            <Link href="/" aria-label="Pitsneakers, ir a la página" className="font-display text-xl tracking-wide lg:hidden">
              PIT<span className="text-accent">S</span>
            </Link>
            <AdminSearch />
            <Link href="/admin/pedidos/nuevo" className="ml-auto inline-flex h-10 shrink-0 items-center rounded-full bg-accent px-4 text-sm font-semibold text-white transition hover:brightness-110">+ Pedido</Link>
          </div>
          {group ? (
            <nav ref={tabs} aria-label={group.label} className="relative flex gap-6 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6 lg:px-10 [&::-webkit-scrollbar]:hidden">
              {group.pages.map((p) => {
                const on = page?.href === p.href;
                return (
                  <Link key={p.href} href={p.href} aria-current={on ? "page" : undefined} className={`flex shrink-0 items-center gap-2 border-b-2 py-3 text-sm font-semibold transition ${on ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}>
                    {p.label}
                    <Badge n={p.badge ? counts[p.badge] : 0} />
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </header>
        <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-paper-raised/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Administración">
        {BAR.map((g) => {
          const Icon = ICONS[g.id];
          const on = group?.id === g.id;
          return (
            <Link key={g.id} href={g.pages[0].href} aria-current={on ? "true" : undefined} className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition ${on ? "text-accent" : "text-muted"}`}>
              <Icon className="h-6 w-6" />
              {g.label}
              {groupCount(g) > 0 ? <span className="rsh-badge absolute right-[24%] top-1.5 h-2.5 w-2.5 rounded-full bg-accent" aria-hidden="true" /> : null}
            </Link>
          );
        })}
        <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className={`relative flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition ${more || (group && !BAR.includes(group)) ? "text-accent" : "text-muted"}`}>
          <MoreIcon className="h-6 w-6" />
          Más
          {ADMIN_GROUPS.slice(4).some((g) => groupCount(g) > 0) ? <span className="rsh-badge absolute right-[24%] top-1.5 h-2.5 w-2.5 rounded-full bg-accent" aria-hidden="true" /> : null}
        </button>
      </nav>

      {more && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Más secciones">
          <button type="button" aria-label="Cerrar" onClick={() => setMore(false)} className="absolute inset-0 bg-black/60" />
          <div className="rsh-sheet absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-3xl border-t border-line bg-paper-raised p-5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" aria-hidden="true" />
            <div className="space-y-6">
              {ADMIN_GROUPS.slice(4).map((g) => (
                <section key={g.id}>
                  <h2 className="font-display text-xl tracking-wide">{g.label}</h2>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {g.pages.map((p) => (
                      <Link key={p.href} href={p.href} onClick={() => setMore(false)} aria-current={page?.href === p.href ? "page" : undefined} className={`flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold ${page?.href === p.href ? "border-accent text-accent" : "border-line"}`}>
                        {p.label}
                        <Badge n={p.badge ? counts[p.badge] : 0} />
                      </Link>
                    ))}
                  </div>
                </section>
              ))}
              <div className="flex items-center justify-between border-t border-line pt-4 text-sm font-semibold text-muted">
                <Link href="/revendedores/panel" className="py-2">Ver como vendedor</Link>
                <form action={logout}>
                  <button type="submit" className="flex items-center gap-2 py-2"><OutIcon className="h-4 w-4" /> Salir</button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
