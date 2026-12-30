import type { Metadata } from "next";
import Link from "next/link";
import { isSkydropxConfigured } from "@/lib/skydropx";
import { matchShipments, type SkyMatch } from "@/lib/sky-match";
import { skyStatusLabel } from "@/lib/tracking-sync";
import { ago } from "@/lib/admin-shared";
import SubmitOnce from "@/components/admin/SubmitOnce";
import { btnGhost, cardCls } from "@/components/reseller/ui";
import { linkGuide } from "./actions";

export const metadata: Metadata = { title: "Guías de Skydropx" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GROUPS: [SkyMatch["kind"], string, string][] = [
  ["clara", "Listas para unir", "El cliente tiene un solo pedido y una sola guía. Al unirla, el pedido toma el estado de Skydropx y al cliente le llega el correo de ese paso."],
  ["repetida", "Elígelas tú", "El cliente tiene varios pedidos o varias guías. Fíjate cuál es de cuál par antes de unirla."],
  ["sin_guia", "Sin guía en Skydropx", "No encontré un envío a nombre de este cliente, ni a su celular o correo. Puede que todavía no se haya despachado, o que se entregara con mensajero."],
];

export default async function GuiasSkydropxPage({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { e, ok } = await searchParams;
  let error = isSkydropxConfigured() ? "" : "Skydropx no está conectado.";
  let data: Awaited<ReturnType<typeof matchShipments>> = { matches: [], shipments: 0, complete: true };
  if (!error) {
    try {
      data = await matchShipments();
    } catch (err) {
      error = `No se pudo leer Skydropx: ${err instanceof Error ? err.message : "intenta de nuevo."}`;
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <Link href="/admin/pedidos" className="text-xs font-semibold uppercase tracking-wide text-muted underline">← Pedidos</Link>
        <h1 className="mt-2 font-display text-4xl tracking-wide sm:text-5xl">Guías de Skydropx</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">Las guías que compras directamente en Skydropx no saben de qué pedido son. Únelas aquí una vez y desde ahí el pedido se actualiza solo.</p>
      </header>
      {e || error ? <p role="alert" className="rounded-xl bg-accent/10 px-4 py-3 text-sm font-semibold text-accent">{e || error}</p> : null}
      {ok ? <p role="status" className="rounded-xl border border-line bg-paper px-4 py-3 text-sm font-semibold">Guía unida al pedido {ok}. <Link className="underline" href={`/admin/pedidos?f=todos&p=${encodeURIComponent(ok)}`}>Ver el pedido</Link></p> : null}
      {GROUPS.map(([kind, title, hint]) => {
        const list = data.matches.filter((m) => m.kind === kind);
        if (list.length === 0) return null;
        return (
          <section key={kind} data-kind={kind} className={`${cardCls} p-4 sm:p-5`}>
            <h2 className="text-sm font-semibold uppercase tracking-wider">{title} ({list.length})</h2>
            <p className="mt-1 max-w-2xl text-xs text-muted">{hint}</p>
            <ul className="mt-3 divide-y divide-line">
              {list.map(({ order: o, guides, buyerOrders }) => (
                <li key={o.id} data-ref={o.reference} className="space-y-2 py-3 text-sm">
                  <p>
                    <Link href={`/admin/pedidos?f=todos&p=${o.reference}`} className="font-semibold underline">{o.productName}{o.size ? ` · ${o.size}` : ""}</Link>
                    <span className="text-muted"> · {o.buyerName}{o.buyerCity ? ` · ${o.buyerCity}` : ""} · {ago(o.createdAt)}{buyerOrders > 1 ? ` · ${buyerOrders} pedidos de este cliente` : ""}{o.buyerEmail ? "" : " · sin correo"}</span>
                  </p>
                  {guides.map((g) => (
                    <form key={g.shipmentId} action={linkGuide} data-guide={g.tracking} data-status={g.trackingStatus} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <input type="hidden" name="id" value={o.id} />
                      <input type="hidden" name="shipment" value={g.shipmentId} />
                      <span className="font-mono">{g.tracking || "sin número"}</span>
                      <span className="rounded-full bg-line px-2.5 py-0.5 text-xs font-semibold">{g.trackingStatus ? skyStatusLabel(g.trackingStatus) : "Sin estado"}</span>
                      <span className="text-xs text-muted">{[g.name, g.city, g.createdAt ? `guía de ${ago(g.createdAt)}` : ""].filter(Boolean).join(" · ")}</span>
                      <SubmitOnce busy="Uniendo…" className={btnGhost}>Unir y actualizar</SubmitOnce>
                    </form>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {!error ? <p className="text-xs text-muted">Leí {data.shipments} envíos{data.complete ? " (todo el historial)" : ", los primeros que entrega Skydropx"}.</p> : null}
    </div>
  );
}
