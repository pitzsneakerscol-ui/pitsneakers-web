import type { Metadata } from "next";
import Link from "next/link";
import StockCheckForm from "@/components/reseller/StockCheckForm";
import { btnGhost } from "@/components/reseller/ui";
import { isDbConfigured } from "@/lib/db";
import { pairsToConfirm, sellerByToken } from "@/lib/stock-check";

export const metadata: Metadata = {
  title: "Confirma tu inventario",
  robots: { index: false, follow: false },
  // El enlace es personal: que no viaje como referencia a otros sitios.
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

export default async function ConfirmarInventarioPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ listo?: string }> }) {
  const [{ token }, { listo }] = await Promise.all([params, searchParams]);
  const seller = isDbConfigured() ? await sellerByToken(token) : null;
  const pairs = seller ? await pairsToConfirm(seller.userId) : [];
  const out = Number(listo) || 0;

  return (
    <section className="mx-auto max-w-xl px-4 pb-28 pt-8 sm:py-14">
      <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">Revendedores</p>
      {!seller ? (
        <>
          <h1 className="mt-3 font-display text-4xl leading-[0.95] tracking-wide sm:text-5xl">Este enlace no sirve</h1>
          <p className="mb-6 mt-3 text-sm text-muted">Abre el del último correo que te mandamos, o entra a tu panel y confirma desde ahí.</p>
          <Link href="/revendedores/inventario" className={btnGhost}>Ir a mi panel</Link>
        </>
      ) : listo !== undefined ? (
        <>
          <h1 className="mt-3 font-display text-4xl leading-[0.95] tracking-wide sm:text-5xl">¡Listo, gracias!</h1>
          <p role="status" className="mb-6 mt-3 text-sm text-muted">
            {pairs.length === 0 ? "No te queda ningún par publicado." : `${pairs.length === 1 ? "Tu par quedó confirmado" : `Tus ${pairs.length} pares quedaron confirmados`} por esta semana.`}
            {out > 0 ? ` ${out === 1 ? "El que marcaste ya salió" : `Los ${out} que marcaste ya salieron`} de la página; en tu panel ${out === 1 ? "queda como reservado" : "quedan como reservados"}, por si fue un error o quieres registrar la venta.` : ""}
          </p>
          <Link href="/revendedores/inventario" className={btnGhost}>Ir a mi panel</Link>
        </>
      ) : pairs.length === 0 ? (
        <>
          <h1 className="mt-3 font-display text-4xl leading-[0.95] tracking-wide sm:text-5xl">Hola, {seller.name}</h1>
          <p className="mb-6 mt-3 text-sm text-muted">No tienes pares publicados por confirmar.</p>
          <Link href="/revendedores/inventario" className={btnGhost}>Ir a mi panel</Link>
        </>
      ) : (
        <>
          <h1 className="mt-3 font-display text-4xl leading-[0.95] tracking-wide sm:text-5xl">¿Todavía {pairs.length === 1 ? "tienes este par" : "tienes estos pares"}?</h1>
          <p className="mb-6 mt-3 text-sm text-muted">Hola, {seller.name}. Si ya vendiste alguno, tócalo para quitarlo. Después confirma con el botón de abajo.</p>
          <StockCheckForm token={token} pairs={pairs} />
        </>
      )}
    </section>
  );
}
