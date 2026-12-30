import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { refreshIfStale } from "@/lib/tracking-sync";
import { getOrderByRef, orderPhotoIds } from "@/lib/catalog-orders";
import { encargoBalance } from "@/lib/encargo-shared";
import { processingFee } from "@/lib/fees";
import { formatPrice } from "@/lib/format";
import { isWompiConfigured } from "@/lib/wompi";
import SubmitOnce from "@/components/admin/SubmitOnce";
import { payBalance } from "./actions";
import { shortDay } from "@/lib/fulfillment-shared";
import { stepsFor } from "@/lib/order-steps";
import { VERIF_CHECKS, isVerified } from "@/lib/verification-shared";
import { getAllGroups } from "@/lib/products";
import { buildGeneralWhatsAppLink } from "@/lib/whatsapp";

export const metadata: Metadata = {
  title: "Estado de tu pedido",
  description: "Mira en qué va tu pedido de Pitsneakers.",
  robots: { index: false, follow: false },
};

// El estado cambia cuando el equipo despacha o la transportadora avisa: siempre se lee de la base de datos.
export const dynamic = "force-dynamic";

const longDay = (ms: number) => new Date(ms).toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" });

export default async function PedidoPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ pago?: string }> }) {
  const [{ ref }, { pago }] = await Promise.all([params, searchParams]);
  const reference = decodeURIComponent(ref).trim().toUpperCase();
  const order = /^PITS-[A-Z0-9]{7}$/.test(reference) ? await getOrderByRef(reference) : null;
  const wa = buildGeneralWhatsAppLink(`Hola! Quiero consultar mi pedido ${reference}.`);
  // Si el pedido va en camino, se le pregunta a la transportadora sin hacer esperar al cliente (lo ve al recargar).
  if (order) after(() => refreshIfStale(order));

  if (!order || order.status !== "pagado") {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-accent">Tu pedido</p>
        <h1 className="mt-3 font-display text-4xl tracking-wide sm:text-5xl">No lo encontramos</h1>
        <p className="mt-3 text-sm text-muted sm:text-base">
          {order
            ? "Todavía no recibimos el pago de este pedido. Si ya pagaste, puede tardar unos minutos en confirmarse."
            : "Revisa que la referencia esté completa (empieza por PITS- y viene en el correo de tu compra)."}
        </p>
        <a href={wa} target="_blank" rel="noreferrer" className="mt-6 inline-flex rounded-full bg-ink px-6 py-3 text-xs font-semibold uppercase tracking-wide text-white hover:bg-ink/85">
          Escribirnos por WhatsApp
        </a>
      </div>
    );
  }

  // Enlace al producto y su colorway, si el par sigue publicado.
  const group = await getAllGroups()
    .then((gs) => gs.find((g) => g.variants.some((v) => v.id === order.productId)))
    .catch(() => undefined);
  const name = `${order.brand} ${order.productName}`.replace(/^(\S+) \1 /, "$1 ");
  const colorway = group?.colorway && !name.toLowerCase().includes(group.colorway.toLowerCase()) ? group.colorway : "";

  const steps = stepsFor(order);
  const incident = order.fulfillment === "incidencia";
  const tracked = order.fulfillment !== "";
  // El primer paso sin completar es el "actual".
  const currentIdx = steps.findIndex((s) => !s.done);
  const verified = isVerified(order.verifChecks);
  // Fotos que tomó el equipo al recibir el par: el cliente las ve una vez verificado.
  const photoIds = verified ? await orderPhotoIds(order.id) : [];
  // Encargo: fotos de Estados Unidos, cuentas y pago del restante cuando el par ya está en Colombia.
  const encargo = order.encStep !== "";
  const usaPhotoIds = encargo && order.encStep !== "pedido" ? await orderPhotoIds(order.id, "usa") : [];
  const balance = encargoBalance(order);
  const payNow = balance > 0 && order.encStep === "colombia";
  const onlineFee = processingFee(balance);
  const waPay = buildGeneralWhatsAppLink(`Hola! Quiero pagar el restante de mi encargo ${reference} (${formatPrice(balance)}).`);

  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="font-display text-3xl tracking-wide sm:text-4xl">{order.fulfillment === "entregado" ? "Tu pedido llegó" : encargo ? "Tu encargo" : "Tu pedido"}</h1>

      <dl className="mt-5 divide-y divide-line border-y border-line text-sm">
        <div className="flex justify-between gap-4 py-3">
          <dt className="font-semibold">Fecha del pedido</dt>
          <dd className="text-muted">{longDay(order.paidAt ?? order.createdAt)}</dd>
        </div>
        <div className="flex justify-between gap-4 py-3">
          <dt className="font-semibold">Referencia</dt>
          <dd className="select-all font-mono text-muted">{order.reference}</dd>
        </div>
        {encargo ? (
          <>
            <div className="flex justify-between gap-4 py-3">
              <dt className="font-semibold">Precio del par</dt>
              <dd className="text-muted">{formatPrice(order.amount - order.fee)}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="font-semibold">Abono</dt>
              <dd className="text-muted">{formatPrice(order.encDeposit)}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="font-semibold">Restante</dt>
              <dd className={balance > 0 ? "font-semibold" : "font-semibold text-emerald-700"}>{balance > 0 ? formatPrice(balance) : "Pagado"}</dd>
            </div>
          </>
        ) : null}
      </dl>

      <div className="mt-5 flex items-center gap-4">
        {order.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={order.image} alt="" className="h-24 w-24 flex-none rounded-xl bg-paper-raised object-cover" />
        ) : null}
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{name}</p>
          {colorway ? <p className="text-sm text-muted">{colorway}</p> : null}
          <p className="mt-1 inline-block rounded-md border border-line px-2 py-0.5 text-xs font-semibold">
            {order.size && order.size !== "Única" ? `Talla: ${order.size}` : "Talla única"} · {order.condition}
          </p>
          {group ? (
            <p className="mt-2">
              <Link href={`/producto/${group.groupSlug}`} className="text-sm font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800">
                Ver producto
              </Link>
            </p>
          ) : null}
        </div>
      </div>

      {payNow ? (
        <section className="mt-6 rounded-xl border border-line bg-paper-raised p-4 sm:p-5">
          <h2 className="font-display text-2xl tracking-wide">Paga el restante</h2>
          <p className="mt-1 text-sm text-muted">Tu par ya está en Colombia. Con {formatPrice(balance)} queda listo para {order.delivery === "recogida" ? "que lo recojas" : "enviártelo"}.</p>
          {pago === "error" ? <p role="alert" className="mt-3 rounded-lg bg-accent/10 px-3 py-2 text-sm font-semibold text-accent">No pudimos abrir el pago. Intenta de nuevo en unos minutos o escríbenos por WhatsApp.</p> : null}
          {pago === "listo" ? (
            <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <meta httpEquiv="refresh" content="10" />
              Si ya pagaste, estamos confirmando tu pago: puede tardar unos minutos y esta página se actualiza sola. No pagues dos veces.
            </p>
          ) : null}
          <div className="mt-4 flex flex-wrap items-start gap-3">
            {isWompiConfigured() ? (
              <form action={payBalance}>
                <input type="hidden" name="ref" value={order.reference} />
                <SubmitOnce busy="Abriendo el pago…" className="inline-flex rounded-full bg-accent px-6 py-3 text-xs font-semibold uppercase tracking-wide text-white hover:brightness-110 disabled:opacity-50">Pagar en línea {formatPrice(balance + onlineFee)}</SubmitOnce>
              </form>
            ) : null}
            <a href={waPay} target="_blank" rel="noreferrer" className="inline-flex rounded-full border border-line px-6 py-3 text-xs font-semibold uppercase tracking-wide hover:border-ink">Pagar por WhatsApp</a>
          </div>
          {isWompiConfigured() ? <p className="mt-3 text-xs text-muted">El pago en línea incluye {formatPrice(onlineFee)} de costo de la pasarela. Por WhatsApp coordinas una transferencia sin ese costo.</p> : null}
        </section>
      ) : null}

      <h2 className="mt-8 font-display text-2xl tracking-wide">{encargo ? "Estado de tu encargo" : "Estado del pedido"}</h2>

      {incident ? (
        <p className="mt-3 rounded-xl bg-accent/10 px-4 py-3 text-sm">
          Estamos revisando algo con tu pedido. Te escribimos por WhatsApp para resolverlo; si prefieres, escríbenos tú.
        </p>
      ) : null}

      {tracked ? (
        <ol className="mt-5">
          {/* Los pasos cumplidos se marcan uno tras otro y la línea avanza hasta el paso en curso (--i da el turno de cada uno). */}
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-4" style={{ "--i": i } as React.CSSProperties}>
              <div className="flex flex-col items-center">
                <span
                  aria-hidden="true"
                  className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-sm font-bold ${s.done ? "track-dot bg-emerald-600 text-white" : "border-2 border-line bg-paper"} ${i === currentIdx && !incident ? "track-now ring-4 ring-emerald-600/15" : ""}`}
                >
                  {s.done ? (
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                      <path className="track-tick" pathLength={1} d="M5 12.5 9.5 17 19 7.5" />
                    </svg>
                  ) : null}
                </span>
                {i < steps.length - 1 ? (
                  <span className="relative my-1 w-0.5 flex-1 bg-line">
                    {s.done && steps[i + 1].done ? <span className="track-line absolute inset-0 bg-emerald-600" /> : null}
                  </span>
                ) : null}
              </div>
              <div className="min-w-0 pb-7">
                <p className={`font-semibold leading-tight ${s.done || i === currentIdx ? "" : "text-muted"}`}>
                  {s.title}
                  <span className="sr-only">{s.done ? " (completado)" : i === currentIdx ? " (en curso)" : " (pendiente)"}</span>
                </p>
                <p className="mt-1 text-sm text-muted">{s.text}</p>
                {s.extra ? <p className="mt-1 select-all text-sm font-semibold">{s.extra}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 rounded-xl border border-line bg-paper-raised px-4 py-3 text-sm text-muted">
          Recibimos tu pago{order.paidAt ? ` el ${shortDay(order.paidAt)}` : ""}. Te avisamos por correo cuando haya novedades con tu pedido.
        </p>
      )}

      {usaPhotoIds.length > 0 ? (
        <section className="mb-4 mt-2 rounded-xl border border-line bg-paper-raised p-4 sm:p-5">
          <h2 className="font-display text-2xl tracking-wide">Tu par en Estados Unidos</h2>
          {order.encDates.usa ? <p className="text-sm text-muted">{shortDay(order.encDates.usa)}</p> : null}
              <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {usaPhotoIds.map((pid, i) => (
                  <li key={pid}>
                    <a href={`/pedido/${order.reference}/foto/${pid}`} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/pedido/${order.reference}/foto/${pid}`} alt={`Foto ${i + 1} de tu par en Estados Unidos`} loading="lazy" className="aspect-square w-full rounded-lg border border-line object-cover" />
                    </a>
                  </li>
                ))}
              </ul>
        </section>
      ) : null}

      {verified ? (
        <section className="mt-2 rounded-xl border border-line bg-paper-raised p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-700">Pits Enigma Verification Process</p>
          <h2 className="mt-1 font-display text-2xl tracking-wide">Tu par fue verificado</h2>
          {order.verifAt ? <p className="text-sm text-muted">{shortDay(order.verifAt)}</p> : null}
          <ul className="mt-3 space-y-2">
            {VERIF_CHECKS.filter((c) => order.verifChecks.includes(c.key)).map((c) => (
              <li key={c.key} className="flex gap-2.5 text-sm">
                <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">✓</span>
                <span>
                  <span className="font-semibold">{c.label}</span>
                  {c.key === "autentico" ? null : <span className="block text-xs text-muted">{c.hint}</span>}
                </span>
              </li>
            ))}
          </ul>
          {photoIds.length > 0 ? (
            <div className="mt-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">Fotos de tu par al recibirlo</p>
              <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {photoIds.map((pid, i) => (
                  <li key={pid}>
                    <a href={`/pedido/${order.reference}/foto/${pid}`} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/pedido/${order.reference}/foto/${pid}`} alt={`Foto ${i + 1} de tu par al recibirlo`} loading="lazy" className="aspect-square w-full rounded-lg border border-line object-cover" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-3">
        <a href={wa} target="_blank" rel="noreferrer" className="inline-flex rounded-full bg-ink px-6 py-3 text-xs font-semibold uppercase tracking-wide text-white hover:bg-ink/85">
          ¿Dudas? Escríbenos
        </a>
        {order.fulfillment === "entregado" ? (
          <Link href={`/resena?ref=${order.reference}`} className="inline-flex rounded-full border border-line px-6 py-3 text-xs font-semibold uppercase tracking-wide hover:border-ink">
            Dejar mi reseña
          </Link>
        ) : null}
      </div>
    </div>
  );
}
