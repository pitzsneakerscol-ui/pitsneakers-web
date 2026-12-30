import type { Metadata } from "next";
import Link from "next/link";
import { listOrderPhotos, listOrders, type CatalogOrder } from "@/lib/catalog-orders";
import { listOrderMails } from "@/lib/order-mail-log";
import { sellerNames } from "@/lib/seller-payout";
import { listItemsToVerify } from "@/lib/item-verification";
import { isLateOrder, needsShipping } from "@/lib/encargo-shared";
import { MAX_PHOTOS, VERIF_RESULTS, isVerified } from "@/lib/verification-shared";
import { ago, waNumber } from "@/lib/admin-shared";
import { siteConfig } from "@/config/site";
import { btnGhost, btnPrimary, cardCls, inputCls } from "@/components/reseller/ui";
import { removePhoto } from "@/app/admin/pedidos/actions";
import QuickVerifyForm from "@/components/admin/QuickVerifyForm";
import ItemVerifyAdmin from "@/components/admin/ItemVerifyAdmin";
import { sellerMissing } from "@/lib/order-next";
import OrderEmailForm from "@/components/admin/OrderEmailForm";

export const metadata: Metadata = { title: "Verificaciones" };

type SP = { e?: string; ok?: string; v?: string; m?: string; ag?: string; ae?: string; q?: string };

/** Texto para comparar sin tildes ni mayúsculas. */
const fold = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const parName = (o: Pick<CatalogOrder, "brand" | "productName">) => `${o.brand} ${o.productName}`.trim().replace(/^(\S+) \1 /, "$1 ");
const sizeOf = (o: Pick<CatalogOrder, "size">) => (o.size && o.size !== "Única" ? `Talla ${o.size}` : "");

/** Dónde está el par hoy, para saber cuáles ya se pueden revisar. */
function whereIs(o: CatalogOrder): { here: boolean; label: string; cls: string } {
  if (o.fulfillment === "preparando") return { here: true, label: "Ya está en el punto", cls: "bg-sky-100 text-sky-800" };
  if (o.sellerDroppedAt) return { here: true, label: `El vendedor ya lo dejó · ${ago(o.sellerDroppedAt)}`, cls: "bg-emerald-100 text-emerald-800" };
  if (o.ownerKind === "casa" || (o.sellerId === 0 && !o.ownerKind && !sellerMissing(o))) return { here: true, label: "Par de la casa", cls: "bg-emerald-100 text-emerald-800" };
  if (o.fulfillment === "hacia_verificacion") return { here: false, label: "Viene en camino", cls: "bg-violet-100 text-violet-800" };
  return { here: false, label: "Aún no llega", cls: "bg-amber-100 text-amber-800" };
}

export default async function VerificacionesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const { e, ok, v, m, ag, ae, q } = await searchParams;
  const [all, items] = await Promise.all([listOrders(), listItemsToVerify().catch(() => [])]);
  const open = all.filter((o) => o.status === "pagado" && needsShipping(o));
  const when = (o: CatalogOrder) => o.paidAt ?? o.createdAt;
  // Por verificar: primero los pares que ya están en el punto, y entre ellos los que llevan más tiempo pagados.
  const pending = open
    .filter((o) => !isVerified(o.verifChecks))
    .sort((a, b) => Number(whereIs(b).here) - Number(whereIs(a).here) || when(a) - when(b));
  const ready = open
    .filter((o) => isVerified(o.verifChecks))
    .sort((a, b) => (b.verifAt ?? 0) - (a.verifAt ?? 0))
    .slice(0, 20);

  const query = String(q ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const words = fold(query).split(" ").filter(Boolean);
  const sellerIds = [...new Set([...pending, ...ready].map((o) => o.sellerId).filter((id): id is number => Boolean(id)))];
  const [names, photos, mails] = await Promise.all([
    sellerNames(sellerIds),
    listOrderPhotos([...pending, ...ready].map((o) => o.id)),
    listOrderMails(ready.map((o) => o.id)),
  ]);
  const shown = pending.filter((o) => {
    if (words.length === 0) return true;
    const hay = fold([parName(o), sizeOf(o), o.reference, o.buyerName, o.ownerName, o.sellerId ? names.get(o.sellerId) ?? "" : ""].join(" · "));
    return words.every((w) => hay.includes(w));
  });

  const base = siteConfig.siteUrl.replace(/\/$/, "");
  const waNotice = (o: CatalogOrder) => {
    const n = waNumber(o.buyerPhone);
    if (!n) return null;
    const msg = `Hola ${o.buyerName.split(" ")[0]} 👋 Tu ${parName(o)}${sizeOf(o) ? ` (${sizeOf(o).toLowerCase()})` : ""} ya pasó nuestra verificación ✅ Aquí ves las fotos que le tomamos y en qué va tu pedido: ${base}/pedido/${o.reference}`;
    return `https://wa.me/${n}?text=${encodeURIComponent(msg)}`;
  };
  const just = ok ? all.find((o) => o.reference === ok) ?? null : null;
  const justWa = just ? waNotice(just) : null;

  return (
    <div className="space-y-6">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-4xl tracking-wide sm:text-5xl">Verificar pares</h1>
          <Link href="/admin/pedidos" className={btnGhost}>Ir a pedidos</Link>
        </div>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Aquí solo están los pares por verificar. Sube las fotos y toca <strong className="text-ink">Verificado</strong>: al cliente le llega el correo con las fotos y el pedido queda listo para despachar. La dirección, la guía y los pagos siguen en Pedidos.
        </p>
      </header>

      {e ? <p role="alert" className="rounded-xl bg-accent/10 px-4 py-3 text-sm font-semibold text-accent">{e}</p> : null}
      {ok && v === "1" ? (
        <p role="status" className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-800">
          <span className="font-mono">{ok}</span> quedó verificado.{" "}
          {m === "1" ? "Al cliente le llegó el correo con las fotos." : m === "0" ? (just && !just.buyerEmail ? "Este pedido no tiene correo del cliente, así que no se le mandó el aviso." : "El correo al cliente no salió.") : "Ya se le había avisado antes al cliente."}
          {m !== "1" && justWa ? <> <a href={justWa} target="_blank" rel="noreferrer" className="underline">Avisarle por WhatsApp</a></> : null}
        </p>
      ) : ok && v === "3" ? (
        <p role="status" className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-800">
          Correo del cliente guardado en <span className="font-mono">{ok}</span>{just?.buyerEmail ? `: ${just.buyerEmail}` : ""}. Todavía no se le mandó nada: sale al verificar o al enviarle las fotos.
        </p>
      ) : ok && v === "2" ? (
        <p role="status" className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-800">
          {m === "1" ? <>Listo: las fotos de <span className="font-mono">{ok}</span> le llegaron al cliente por correo{just?.buyerEmail ? ` (${just.buyerEmail})` : ""}.</> : m === "0" ? <>Las fotos de <span className="font-mono">{ok}</span> quedaron guardadas, pero el correo no salió.</> : <>Fotos guardadas en <span className="font-mono">{ok}</span>: el cliente ya las ve en la página de su pedido. No se le mandó correo.</>}
          {m !== "1" && justWa ? <> <a href={justWa} target="_blank" rel="noreferrer" className="underline">Avisarle por WhatsApp</a></> : null}
        </p>
      ) : ok ? (
        <p role="status" className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-800">
          Fotos guardadas en <span className="font-mono">{ok}</span>. Sigue en la lista hasta que lo des por verificado.
        </p>
      ) : null}
      {ag === "1" ? <p role="status" className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-800">La guía se compró sola al verificar el par: descarga la etiqueta en Pedidos y pégala al paquete.</p> : null}
      {ae ? <p role="alert" className="rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">La verificación quedó guardada, pero la guía no se pudo comprar sola. {ae} Puedes generarla a mano en Pedidos.</p> : null}

      <section aria-labelledby="por-verificar" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="por-verificar" className="font-display text-2xl tracking-wide">
            Por verificar <span className="text-accent">{pending.length}</span>
          </h2>
          {pending.length > 0 ? <p className="text-xs text-muted">{pending.filter((o) => whereIs(o).here).length} ya en el punto</p> : null}
        </div>

        {pending.length > 5 || query ? (
          <form action="/admin/verificaciones" role="search" className="flex flex-wrap gap-2">
            <label htmlFor="buscar-par" className="sr-only">Buscar un par por verificar</label>
            <input id="buscar-par" name="q" type="search" defaultValue={query} enterKeyHint="search" autoComplete="off" maxLength={80} placeholder="Par, talla, referencia, cliente o vendedor" className={`${inputCls} min-w-0 flex-1 basis-56`} />
            <button type="submit" className={btnPrimary}>Buscar</button>
            {query ? <Link href="/admin/verificaciones" className={btnGhost}>Ver todos</Link> : null}
          </form>
        ) : null}

        {shown.length === 0 ? (
          <div className={`${cardCls} px-6 py-12 text-center text-sm text-muted`}>
            {query ? `Ningún par por verificar tiene “${query}”. Prueba con menos palabras.` : "No hay pares por verificar. Cuando entre un pedido pagado aparece aquí."}
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {shown.map((o) => {
              const w = whereIs(o);
              const ids = photos.get(o.id) ?? [];
              const late = isLateOrder(o);
              const problem = o.verifResult === "no_autentico" || o.verifResult === "detalle" ? VERIF_RESULTS.find((r) => r.key === o.verifResult)?.label : "";
              return (
                <li key={o.id} id={o.reference} className={`${cardCls} min-w-0 scroll-mt-24 space-y-3 p-4 sm:p-5 ${late ? "ring-1 ring-accent/60" : ""}`}>
                  <div className="flex min-w-0 items-start gap-3">
                    {o.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={o.image} alt="" loading="lazy" className="h-16 w-16 flex-none rounded-lg bg-paper object-cover" />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-snug">{parName(o)}</p>
                      <p className="text-xs text-muted">
                        {[sizeOf(o), o.condition].filter(Boolean).join(" · ")} · <span className="font-mono">{o.reference}</span>
                      </p>
                      <p className="mt-0.5 break-words text-xs text-muted">
                        Cliente: <span className="text-ink">{o.buyerName || "sin nombre"}</span>
                        {o.sellerId ? <> · Vendedor: <span className="text-ink">{names.get(o.sellerId) ?? `#${o.sellerId}`}</span></> : o.ownerName ? <> · Vendedor: <span className="text-ink">{o.ownerName}</span></> : null}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold uppercase tracking-wider">
                    <span className={`rounded-full px-2.5 py-1 ${w.cls}`}>{w.label}</span>
                    {late ? <span className="rounded-full bg-accent px-2.5 py-1 text-white">Atrasado · pagado {ago(when(o))}</span> : null}
                    {problem ? <span className="rounded-full bg-accent/10 px-2.5 py-1 text-accent">{problem}</span> : null}
                  </div>

                  {ids.length > 0 ? (
                    <ul className="flex flex-wrap gap-2" aria-label="Fotos ya guardadas">
                      {ids.map((pid) => (
                        <li key={pid} className="relative">
                          <a href={`/admin/pedidos/foto/${pid}`} target="_blank" rel="noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/admin/pedidos/foto/${pid}`} alt="Foto guardada" loading="lazy" className="h-20 w-20 rounded-lg border border-line object-cover" />
                          </a>
                          <form action={removePhoto} className="absolute -right-1.5 -top-1.5">
                            <input type="hidden" name="photo" value={pid} />
                            <input type="hidden" name="ref" value={o.reference} />
                            <input type="hidden" name="from" value="verificaciones" />
                            <button type="submit" aria-label="Borrar foto" className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-white hover:bg-accent">×</button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {!o.buyerEmail ? <OrderEmailForm orderId={o.id} email="" from="verificaciones" /> : null}

                  {o.verifResult === "no_autentico" ? (
                    <p className="rounded-lg bg-accent/10 px-3 py-2 text-sm text-accent">Este par quedó marcado como no auténtico. Resuélvelo en el pedido completo.</p>
                  ) : (
                    // La clave cambia al guardar fotos: así las ya subidas no quedan otra vez en la fila por subir.
                    <QuickVerifyForm key={`${o.id}:${ids.length}`} orderId={o.id} room={MAX_PHOTOS - ids.length} saved={ids.length} buyerHasEmail={Boolean(o.buyerEmail)} />
                  )}
                  <Link href={`/admin/pedidos?q=${o.reference}#${o.reference}`} className="block text-xs font-semibold text-muted underline hover:text-ink">
                    ¿Tiene un problema o falta algo? Abrir el pedido completo
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {items.length > 0 ? (
        <section aria-labelledby="comprados" className="space-y-3">
          <h2 id="comprados" className="font-display text-2xl tracking-wide">
            Pares comprados a vendedores <span className="text-accent">{items.length}</span>
          </h2>
          <p className="max-w-2xl text-xs text-muted">Pares que le compraste a un vendedor por fuera de la página y siguen sin conclusión. Aquí el aviso le llega al vendedor, no a un cliente.</p>
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {items.map((i) => (
              <li key={i.id} className={`${cardCls} min-w-0 p-4 sm:p-5`}>
                <p className="font-semibold leading-snug">{i.par}</p>
                <p className="text-xs text-muted">
                  {i.size ? `Talla ${i.size} · ` : ""}Vendedor: <Link href={`/admin/revendedores/${i.userId}`} className="text-ink underline">{i.seller}</Link>
                </p>
                <p className="mt-2 text-[11px] font-semibold uppercase tracking-wider">
                  <span className={`rounded-full px-2.5 py-1 ${i.receivedAt ? "bg-sky-100 text-sky-800" : i.droppedAt ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                    {i.receivedAt ? "Ya está en el punto" : i.droppedAt ? `El vendedor ya lo entregó · ${ago(i.droppedAt)}` : "Aún no llega"}
                  </span>
                </p>
                <ItemVerifyAdmin itemId={i.id} v={i.v} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {ready.length > 0 ? (
        <section aria-labelledby="listos" className="space-y-3">
          <h2 id="listos" className="font-display text-2xl tracking-wide">
            Verificados, por despachar <span className="text-muted">{ready.length}</span>
          </h2>
          <ul className={`${cardCls} divide-y divide-line`}>
            {ready.map((o) => {
              const mail = (mails.get(o.id) ?? []).filter((x) => x.kind === "verificado").pop();
              const wa = waNotice(o);
              const ids = photos.get(o.id) ?? [];
              const n = ids.length;
              return (
                <li key={o.id} id={o.reference} className="flex scroll-mt-24 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold leading-snug">{parName(o)}</p>
                    <p className="text-xs text-muted">
                      {[sizeOf(o), o.buyerName].filter(Boolean).join(" · ")} · <span className="font-mono">{o.reference}</span> · {n} foto{n === 1 ? "" : "s"}{o.verifAt ? ` · ${ago(o.verifAt)}` : ""}
                    </p>
                    <p className={`mt-0.5 text-xs font-semibold ${mail?.ok ? "text-emerald-700" : "text-amber-700"}`}>
                      {mail?.ok ? `✓ Correo de verificado enviado a ${mail.recipient}${n === 0 ? " (sin fotos)" : ""}` : !o.buyerEmail ? "Pedido sin correo del cliente: avísale por WhatsApp" : mail ? "✕ El correo de verificado no salió: avísale por WhatsApp" : "Sin correo de verificado anotado"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {wa ? <a href={wa} target="_blank" rel="noreferrer" className={btnGhost}>Avisar por WhatsApp</a> : null}
                    <Link href={`/pedido/${o.reference}`} target="_blank" className={btnGhost}>Ver lo que ve el cliente</Link>
                    <Link href={`/admin/pedidos?q=${o.reference}#${o.reference}`} className={btnGhost}>Despachar</Link>
                  </div>
                  {!o.buyerEmail ? <div className="basis-full"><OrderEmailForm orderId={o.id} email="" from="verificaciones" /></div> : null}
                  <details className={`basis-full rounded-lg border ${n === 0 ? "border-amber-400/70" : "border-line"}`}>
                    <summary className={`cursor-pointer px-3 py-2 text-xs font-semibold uppercase tracking-wider ${n === 0 ? "" : "text-muted"}`}>
                      {n === 0 ? "Quedó verificado sin fotos · agregar fotos" : n >= MAX_PHOTOS ? `Ver las ${n} fotos` : `Ver o agregar fotos (${n} de ${MAX_PHOTOS})`}
                    </summary>
                    <div className="space-y-3 border-t border-line p-3">
                      {n > 0 ? (
                        <ul className="flex flex-wrap gap-2" aria-label="Fotos ya guardadas">
                          {ids.map((pid) => (
                            <li key={pid} className="relative">
                              <a href={`/admin/pedidos/foto/${pid}`} target="_blank" rel="noreferrer">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`/admin/pedidos/foto/${pid}`} alt="Foto guardada" loading="lazy" className="h-20 w-20 rounded-lg border border-line object-cover" />
                              </a>
                              <form action={removePhoto} className="absolute -right-1.5 -top-1.5">
                                <input type="hidden" name="photo" value={pid} />
                                <input type="hidden" name="ref" value={o.reference} />
                                <input type="hidden" name="from" value="verificaciones" />
                                <button type="submit" aria-label="Borrar foto" className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-white hover:bg-accent">×</button>
                              </form>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <QuickVerifyForm key={`${o.id}:${n}`} orderId={o.id} room={MAX_PHOTOS - n} saved={n} buyerHasEmail={Boolean(o.buyerEmail)} verified />
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
