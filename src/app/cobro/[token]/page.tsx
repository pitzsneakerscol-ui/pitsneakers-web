import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PayoutForm from "@/components/reseller/PayoutForm";
import { openPayLink, payAmount } from "@/lib/pay-link";
import { PAYOUT_WINDOW, payoutDestination } from "@/lib/payout-shared";
import { formatPrice } from "@/lib/format";
import { cleanLook } from "@/lib/clean-look";
import { savePayFromLink } from "./actions";

export const metadata: Metadata = { title: "Datos para tu pago", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function CobroPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const open = await openPayLink(token);
  if (!open) notFound();
  const { order: o, link, target } = open;
  const paid = o.payoutStatus !== "pendiente";
  // Sin cuenta puede corregir lo que puso mientras no hayamos empezado a pagarle.
  const editable = !paid && (!target || !o.sellerId);
  return (
    <div className={cleanLook}>
      <div className="mx-auto max-w-xl space-y-5 px-4 py-8 sm:py-12">
        <header>
          <h1 className="font-display text-3xl tracking-wide">{paid ? "Tu pago ya está en marcha" : "¿Dónde te consignamos?"}</h1>
          <p className="mt-2 text-sm text-muted">
            {`${o.brand} ${o.productName}`.replace(/^(\S+) \1 /i, "$1 ")}
            {o.size && o.size !== "Única" ? ` · talla ${o.size}` : ""}
          </p>
          <p className="mt-3 text-sm">Vas a recibir <strong className="text-2xl tabular-nums">{formatPrice(payAmount(o))}</strong></p>
        </header>
        {target ? (
          <p className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
            Te consignamos a <strong>{payoutDestination(target)}</strong> ({target.holder}). El pago tarda {PAYOUT_WINDOW} desde que se entrega el par.
            {editable ? " Si algo está mal, corrígelo abajo." : " Para cambiarlo, escríbenos o entra a tu cuenta."}
          </p>
        ) : null}
        {editable ? <PayoutForm initial={null} action={savePayFromLink.bind(null, token)} saved={Boolean(link.info ?? target)} /> : null}
        {o.sellerId ? <p className="text-sm text-muted">También puedes verlo en <Link href="/revendedores/cuenta" className="font-semibold underline">tu cuenta</Link>.</p> : null}
      </div>
    </div>
  );
}
