"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { startCheckout } from "@/app/comprar/actions";
import { formatPrice } from "@/lib/format";
import { processingFee } from "@/lib/fees";
import { feeAfterPerk } from "@/lib/leagues";
import { btnAccent, inputCls, labelCls, submitWith } from "@/components/reseller/ui";
import DeliveryFields from "@/components/DeliveryFields";
import { shipFeeFor, type Delivery } from "@/lib/delivery-shared";
import { feedItemId, trackMeta } from "@/lib/meta-client";
import { flyPairTo } from "@/lib/fly-pair";

/** "Comprar ahora": pide los datos y manda a pagar en Wompi (PSE, Nequi, tarjeta). El envío a todo el país se suma al total; en Bogotá se puede recoger gratis. */
/** Los tres pasos reales de la compra en línea. */
const STEPS = ["Tus datos", "Pago en Wompi", "Verificamos y enviamos"];

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export default function CheckoutForm({ productId, size, name, price, test, image }: { productId: string; size: string; name: string; price: number; test: boolean; /** Foto del par, para tenerlo a la vista mientras se llenan los datos. */ image?: string }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Delivery>("envio");
  const thumbRef = useRef<HTMLSpanElement>(null);
  // Al abrir, el par "viaja" desde la foto de la ficha hasta la miniatura del formulario.
  useEffect(() => {
    if (!open) return;
    return flyPairTo(thumbRef.current, image);
  }, [open, image]);
  const [state, action, pending] = useActionState(startCheckout, undefined);
  // Beneficio de liga: si hay un comprador con sesión cuya liga cubre parte del costo, se descuenta.
  const [perk, setPerk] = useState<{ pct: number; league: string }>({ pct: 0, league: "" });
  // El botón fijo de la página de producto (celular) abre este formulario.
  useEffect(() => {
    const abrir = () => setOpen(true);
    window.addEventListener("pit:open-checkout", abrir);
    return () => window.removeEventListener("pit:open-checkout", abrir);
  }, []);
  // La ficha del par esconde su barra fija de compra mientras este formulario está abierto: aquí el único botón es el de pagar.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("pit:checkout-state", { detail: open }));
    return () => {
      if (open) window.dispatchEvent(new CustomEvent("pit:checkout-state", { detail: false }));
    };
  }, [open]);
  // Píxel de Meta: abrió el formulario de pago.
  useEffect(() => {
    if (!open) return;
    trackMeta("InitiateCheckout", { content_ids: [feedItemId(productId, size)], content_type: "product", content_name: name, num_items: 1, value: price, currency: "COP" });
  }, [open, productId, size, name, price]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    fetch("/api/cuenta/estado", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { in?: boolean; feeDiscountPct?: number; league?: string } | null) => {
        if (live && d?.in && d.feeDiscountPct) setPerk({ pct: d.feeDiscountPct, league: d.league ?? "" });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [open]);
  // El costo del pago en línea se calcula sobre el par más el envío (lo que realmente se paga).
  const ship = shipFeeFor(mode);
  const fee = feeAfterPerk(processingFee(price + ship), perk.pct);
  const total = price + ship + fee;

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} aria-label={`Comprar ahora por ${formatPrice(price)}`} className={`${btnAccent} btn-buy buy-pop w-full whitespace-nowrap !px-3 !py-4 !text-sm`}>
        Comprar ahora
        {/* En celulares angostos el botón va a media tarjeta: la flecha solo sale cuando cabe. */}
        <span className="buy-arrow hidden min-[430px]:inline" aria-hidden="true">→</span>
      </button>
    );
  }

  return (
    <form onSubmit={submitWith(action)} className="checkout-in space-y-3 rounded-2xl border border-ink/20 bg-paper-raised p-4 sm:p-5">
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="size" value={size} />
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {image ? (
            // El fondo claro va en el marco y no en la foto: así el par se ve igual de día y en modo noche.
            <span ref={thumbRef} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#ebe8e2] p-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="" className="h-full w-full object-contain mix-blend-multiply" />
            </span>
          ) : null}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="text-xs text-muted">{size && size !== "Única" ? `Talla ${size} · ` : ""}{formatPrice(price)}</p>
          </div>
        </div>
        <button type="button" onClick={() => setOpen(false)} className="shrink-0 text-xs font-semibold uppercase tracking-wide text-muted hover:text-ink">Cerrar</button>
      </div>
      <ol className="flex items-start gap-2 border-y border-line py-3 text-[11px] leading-tight" aria-label="Pasos de la compra">
        {STEPS.map((s, i) => (
          <li key={s} className={`flex min-w-0 flex-1 items-start gap-1.5 ${i === 0 ? "font-semibold text-ink" : "text-muted"}`} aria-current={i === 0 ? "step" : undefined}>
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${i === 0 ? "bg-accent text-white" : "border border-line"}`}>{i + 1}</span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
      {test && <p className="rounded-lg bg-amber-100 px-3 py-2 text-xs text-amber-900">Modo de pruebas: no se cobra dinero real.</p>}
      <div>
        <label htmlFor="co-name" className={labelCls}>Nombre y apellido</label>
        <input id="co-name" name="name" required autoComplete="name" maxLength={80} className={inputCls} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="co-email" className={labelCls}>Correo</label>
          <input id="co-email" name="email" type="email" required autoComplete="email" maxLength={120} className={inputCls} />
        </div>
        <div>
          <label htmlFor="co-phone" className={labelCls}>Celular</label>
          <input id="co-phone" name="phone" type="tel" inputMode="numeric" required autoComplete="tel-national" placeholder="3001234567" maxLength={14} className={inputCls} />
        </div>
      </div>
      <DeliveryFields idPrefix="co" mode={mode} onMode={setMode} />
      <div>
        <label htmlFor="co-credit" className={labelCls}>Código de crédito (opcional)</label>
        <input id="co-credit" name="credit" autoComplete="off" autoCapitalize="characters" maxLength={20} placeholder="CRED-XXXXXXX" className={`${inputCls} font-mono tracking-wider`} />
        <p className="mt-1 text-[11px] text-muted">Si ganaste en la trivia, escribe tu código y usa el mismo correo que dejaste al jugar.</p>
      </div>
      {/* Campo trampa para bots: las personas no lo ven. */}
      <div className="hidden" aria-hidden="true">
        <input name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {/* Resumen del cobro: el par, el envío, el costo de procesar el pago en línea y el total. */}
      <dl className="space-y-1 rounded-xl bg-paper px-4 py-3 text-sm">
        <div className="flex justify-between"><dt className="text-muted">Par</dt><dd className="tabular-nums">{formatPrice(price)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">{mode === "recogida" ? "Entrega (recoges en Bogotá)" : "Envío"}</dt><dd className="tabular-nums">{ship === 0 ? "Gratis" : formatPrice(ship)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Costo del pago en línea{perk.pct > 0 ? ` · beneficio liga ${perk.league}` : ""}</dt><dd className="tabular-nums">{fee === 0 ? "Cubierto" : formatPrice(fee)}</dd></div>
        <div className="flex justify-between border-t border-line pt-1 font-semibold"><dt>Total a pagar</dt><dd className="tabular-nums">{formatPrice(total)}</dd></div>
      </dl>
      <p className="text-[11px] text-muted">Es lo que cobra la pasarela por procesar PSE, Nequi o tarjeta. Si prefieres no pagarlo, escríbenos por WhatsApp y acordamos otro medio de pago. Si usas un código de crédito, el costo se recalcula sobre el valor ya descontado.</p>
      {state?.error && <p role="alert" className="rounded-lg bg-accent/10 px-3 py-2 text-sm text-accent">{state.error}</p>}
      <button type="submit" disabled={pending} className={`${btnAccent} btn-buy w-full !py-3.5 !text-sm`}>
        <LockIcon />
        {pending ? "Llevándote a Wompi…" : `Pagar ${formatPrice(total)} con Wompi`}
      </button>
      <p className="text-center text-[11px] text-muted">
        PSE, Nequi o tarjeta. Pago seguro en Wompi (Bancolombia). {mode === "recogida" ? "Te avisamos por correo cuando tu par esté verificado y listo para recoger." : "Cuando sale tu pedido te mandamos el número de guía por correo."} Al pagar aceptas nuestras{" "}
        <Link href="/politicas" className="underline underline-offset-2 hover:text-ink">políticas de compra y datos</Link>; tienes 5 días hábiles de retracto.
      </p>
    </form>
  );
}
