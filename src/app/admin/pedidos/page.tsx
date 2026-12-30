import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { syncTracking, skyStatusLabel } from "@/lib/tracking-sync";
import { syncSalesSheet } from "@/lib/sales-sheet";
import { backfillSellers, listOrderPhotos, listOrders, type CatalogOrder, type OrderStatus } from "@/lib/catalog-orders";
import { ORDER_MAIL_LABEL, currentMailKind, listOrderMails, type OrderMailKind } from "@/lib/order-mail-log";
import { getPayoutInfos, sellerNames } from "@/lib/seller-payout";
import { verificationPointLines } from "@/lib/seller-confirm-shared";
import { PAYOUT_CLS, PAYOUT_LABEL, PAYOUT_STATUSES, PAYOUT_WINDOW, payoutDestination } from "@/lib/payout-shared";
import { shippingLine } from "@/lib/shipping-shared";
import { pickupNameOf } from "@/lib/delivery-shared";
import { ago } from "@/lib/admin-shared";
import { formatPrice } from "@/lib/format";
import { isWompiConfigured, isWompiTest } from "@/lib/wompi";
import { siteConfig } from "@/config/site";
import { btnGhost, btnPrimary, cardCls, inputCls, selectAutoCls } from "@/components/reseller/ui";
import { CARRIERS, COURIER_NEAR, DIRECT_CARRIER, FULFILLMENT_CLS, FULFILLMENT_LABEL, FULFILLMENT_STEPS, LATE_HOURS, isMessenger, isToShip } from "@/lib/fulfillment-shared";
import { CARRIER_LABEL, getCredits, isSkydropxConfigured } from "@/lib/skydropx";
import { cancelOrderGuide, copyShipping, deleteArchivedOrders, deleteOrder, deleteSelectedOrders, deliverAndNotify, deliverQuietly, generateGuide, generateSelectedGuides, notifyArriving, readyForPickup, refreshGuide, removePhoto, resendOrderMail, saveFulfillment, saveOrderSeller, savePayoutStatus, saveShipping, confirmSellerOrder, verifyOrder } from "./actions";
import DeliveredButton from "@/components/admin/DeliveredButton";
import ShippingFields from "@/components/ShippingFields";
import OrderEmailForm from "@/components/admin/OrderEmailForm";
import OrderBulkBar from "@/components/admin/OrderBulkBar";
import { guideBlock } from "@/lib/order-guide-shared";
import OrderSellerForm from "@/components/admin/OrderSellerForm";
import { sellerOptions } from "@/lib/order-seller";
import { waNumber } from "@/lib/admin-shared";
import { nextStep, owesSeller, payoutDue, sellerMissing, sellerReceives } from "@/lib/order-next";
import PhotoPicker from "@/components/admin/PhotoPicker";
import { MAX_PHOTOS, REQUIRED_CHECKS, VERIF_CHECKS, VERIF_RESULTS, isVerified } from "@/lib/verification-shared";
import { sourceKey, sourceLabel } from "@/lib/attribution-shared";
import { copySources, manualChannel, sameBuyer } from "@/lib/sale-shared";
import EncargoPanel from "@/components/admin/EncargoPanel";
import { ENCARGO_CLS, ENCARGO_LABEL, collectedAmount, encargoBalance, encargoOpen, isLateOrder, needsShipping } from "@/lib/encargo-shared";

export const metadata: Metadata = { title: "Pedidos" };

const STATUS: Record<OrderStatus, { label: string; cls: string }> = {
  pagado: { label: "Pagado", cls: "bg-emerald-100 text-emerald-800" },
  pendiente: { label: "Sin pagar", cls: "bg-amber-100 text-amber-800" },
  rechazado: { label: "Rechazado", cls: "bg-line text-muted" },
  anulado: { label: "Anulado", cls: "bg-line text-muted" },
  error: { label: "Revisar", cls: "bg-accent/10 text-accent" },
};

const FILTERS = [
  ["por-despachar", "Por despachar"],
  ["encargos", "Encargos"],
  ["despachado", "En camino"],
  ["incidencia", "Con problema"],
  ["por-pagar", "Pagar a vendedores"],
  ["pendiente", "Sin pagar"],
  ["todos", "Todos"],
  ["archivados", "Archivados"],
] as const;

/** Un pedido pagado y entregado se archiva solo (si era de un revendedor, cuando ya se le pagó): sale de la lista principal y queda en el filtro "Archivados". */
const isArchived = (o: CatalogOrder) => o.status === "pagado" && o.fulfillment === "entregado" && !owesSeller(o);

/** Texto para comparar sin tildes ni mayúsculas. */
const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

type SP = { f?: string; e?: string; ok?: string; m?: string; g?: string; s?: string; ag?: string; ae?: string; del?: string; ref?: string; nb?: string; gg?: string; gi?: string; ge?: string; gr?: string; cp?: string; q?: string; p?: string; de?: string; dm?: string; dx?: string };

/** Mensaje para pedirle el par a quien lo vendió por WhatsApp: dónde dejarlo y cuánto se le consigna. */
const sellerDropText = (o: CatalogOrder) =>
  `Hola ${o.ownerName.split(" ")[0]} 👋 Quedó confirmada la venta de tu ${`${o.brand} ${o.productName}`.replace(/^(\S+) \1 /i, "$1 ")}${o.size && o.size !== "Única" ? ` talla ${o.size}` : ""}.\n\nEl par va a nuestro punto de verificación:\n${verificationPointLines().join("\n")}\n\nEl envío tiene que llegar pago. Cuando el par pase la verificación y se entregue, te consignamos ${formatPrice(o.ownerPayout)}. ¿Cuándo lo puedes dejar o enviar?`;

// Comprar varias guías de una vez tarda más que una acción normal.
export const maxDuration = 300;

/** Saldo de créditos de Skydropx (null si no está conectado o no respondió: el panel sigue funcionando). */
async function skySaldo(): Promise<{ balance: number; currency: string } | null> {
  if (!isSkydropxConfigured()) return null;
  return getCredits().catch(() => null);
}

export default async function PedidosPage({ searchParams }: { searchParams: Promise<SP> }) {
  const { f, e, ok, m, g, s, ag, ae, del, ref, nb, gg, gi, ge, gr, cp, q, p, de, dm, dx } = await searchParams;
  const sky = isSkydropxConfigured();
  // Pone al día el rastreo de los pedidos en camino sin hacer esperar la página (se ve al recargar).
  if (sky) after(() => syncTracking({ staleMs: 10 * 60_000, limit: 10 }).catch(() => undefined));
  // Hoja de ventas: manda las ventas que falten (nuevas o con cambios). Sin hoja conectada o sin pendientes no hace nada.
  after(() => syncSalesSheet().catch(() => undefined));
  const credits = await skySaldo();
  type Filter = (typeof FILTERS)[number][0];
  // Al entrar se ve lo que falta por enviar; al buscar, todos los pedidos.
  const filter: Filter = FILTERS.some(([k]) => k === f) ? (f as Filter) : String(q ?? "").trim() ? "todos" : "por-despachar";
  await backfillSellers().catch(() => undefined);
  const all = await listOrders();
  // Buscador: cada palabra tiene que estar en el pedido (par, talla, cliente, celular, ciudad, dirección, referencia, guía…).
  const query = String(q ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const words = fold(query).split(" ").filter(Boolean);
  const allSellerNames = words.length > 0 ? await sellerNames([...new Set(all.map((o) => o.sellerId).filter((id): id is number => Boolean(id)))]) : new Map<number, string>();
  const found = (o: (typeof all)[number]) => {
    if (words.length === 0) return true;
    const hay = fold([o.brand, o.productName, o.productId, o.size ? `talla ${o.size}` : "", o.condition, o.reference, o.buyerName, o.buyerEmail, o.buyerCity, o.shipDepartment, o.shipAddress, o.shipComplement, o.shipDocument, o.carrier, o.tracking, o.paymentMethod, o.ownerName, o.sellerId ? allSellerNames.get(o.sellerId) ?? "" : ""].join(" · "));
    const phone = o.buyerPhone.replace(/\D/g, "");
    // Un número corto ("4", "9.5") tiene que estar como palabra completa: si no, "talla 6" saldría en cualquier referencia que tenga un 6.
    const whole = new Set(hay.replace(/,/g, ".").split(/[^a-z0-9.]+/));
    return words.every((w) => (/^\d+([.,]\d+)?$/.test(w) ? (w.length >= 4 ? hay.includes(w) || phone.includes(w) : whole.has(w.replace(",", "."))) : hay.includes(w)));
  };
  const inFilter = (o: (typeof all)[number], view: Filter) => {
    switch (view) {
      case "por-despachar": return o.status === "pagado" && needsShipping(o);
      case "encargos": return o.encStep !== "" && !isArchived(o);
      case "despachado": return o.status === "pagado" && o.fulfillment === "despachado";
      case "archivados": return isArchived(o);
      case "incidencia": return o.status === "pagado" && o.fulfillment === "incidencia";
      case "pendiente": return o.status === "pendiente";
      case "por-pagar": return owesSeller(o);
      default: return words.length > 0 || !isArchived(o);
    }
  };
  const listed = all.filter(found).filter((o) => inFilter(o, filter));
  // Solo se abre un pedido a la vez: el que se tocó, el que se acaba de cambiar, el del aviso de error o el único encontrado.
  const wanted = p ?? ok ?? /PITS-[A-Z0-9]{7}/.exec(e ?? "")?.[0] ?? "";
  const opened = all.find((o) => o.reference === wanted) ?? (words.length > 0 && listed.length === 1 ? listed[0] : undefined);
  // Si el pedido abierto ya no es de esta lista (se acaba de despachar, por ejemplo), sale de primero para no perderlo de vista.
  const rows = opened && !listed.includes(opened) ? [opened, ...listed] : listed;
  const filterHref = (k: string) => {
    const sp = new URLSearchParams({ f: k });
    if (query) sp.set("q", query);
    return `/admin/pedidos?${sp}`;
  };
  const viewHref = filterHref(filter);
  // Pedidos de los que se pueden copiar los datos de envío a otro (mismo cliente que repite, o varios pares a una dirección).
  const shipSources = copySources(all).slice(0, 120);
  const archivedCount = all.filter(isArchived).length;
  const owed = all.filter(owesSeller);
  const owedTotal = owed.reduce((sum, o) => sum + sellerReceives(o), 0);
  const sellerIds = [...new Set((opened ? [opened] : []).map((o) => o.sellerId).filter((id): id is number => Boolean(id)))];
  const [names, payInfos] = await Promise.all([sellerNames(sellerIds), getPayoutInfos(sellerIds)]);
  const sellers = opened?.status === "pagado" ? await sellerOptions(all) : { accounts: [], known: [] };
  const openIds = opened ? [opened.id] : [];
  const photos = await listOrderPhotos(openIds);
  const usaPhotos = await listOrderPhotos(openIds, "usa");
  const mails = await listOrderMails(openIds);
  const mailWhen = (ms: number) => new Date(ms).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" });
  const paid = all.filter((o) => o.status === "pagado");
  const total = paid.reduce((s, o) => s + collectedAmount(o), 0);
  const toShip = paid.filter(needsShipping);
  const encargos = paid.filter(encargoOpen);
  const encargosOwed = encargos.reduce((sum, o) => sum + encargoBalance(o), 0);
  const late = toShip.filter(isLateOrder);
  const inTransit = paid.filter((o) => o.fulfillment === "despachado").length;
  const incidents = paid.filter((o) => o.fulfillment === "incidencia").length;
  const configured = isWompiConfigured();
  const base = siteConfig.siteUrl.replace(/\/$/, "");
  // Ventas pagadas agrupadas por el anuncio o la campaña que trajo al comprador (solo las que traen origen).
  const sourceTotals = new Map<string, { n: number; total: number }>();
  for (const o of paid) {
    const key = sourceKey(o.source);
    if (!key) continue;
    const t = sourceTotals.get(key) ?? { n: 0, total: 0 };
    sourceTotals.set(key, { n: t.n + 1, total: t.total + collectedAmount(o) });
  }
  const bySource = [...sourceTotals].map(([src, t]) => ({ src, ...t })).sort((a, b) => b.n - a.n || b.total - a.total);

  return (
    <div className="space-y-6">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-4xl tracking-wide sm:text-5xl">Pedidos</h1>
          <Link href="/admin/pedidos/nuevo?tipo=encargo" className={btnGhost}>Crear encargo</Link>
        </div>
      </header>

      {ag === "1" ? <p role="status" className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-800">La guía se compró sola al verificar el par: descarga la etiqueta en el pedido y pégala al paquete.</p> : null}
      {ae ? <p role="alert" className="rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">La verificación quedó guardada, pero la guía no se pudo comprar sola. {ae} Puedes generarla a mano en el pedido.</p> : null}
      {e ? <p role="alert" className="rounded-xl bg-accent/10 px-4 py-3 text-sm font-semibold text-accent">{e}</p> : null}
      {del ? (
        <p role="status" className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-800">
          {ref ? <>Pedido <span className="font-mono">{ref}</span> eliminado para siempre.</> : `${del} pedido${del === "1" ? "" : "s"} eliminado${del === "1" ? "" : "s"} para siempre.`}
        </p>
      ) : null}
      {de && de !== "0" ? (
        <p role="status" className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-800">
          {de === "1" ? "Pedido marcado como entregado." : `${de} pedidos marcados como entregados.`} {dm ? (dm === "1" ? "Le avisamos a 1 cliente por correo." : `Les avisamos a ${dm} clientes por correo.`) : dx ? "" : "No se le avisó nada al cliente."}{dx ? ` No salió el correo de ${dx} (sin correo registrado o falló el envío).` : ""} Quedan en “Archivados”, o en “Pagar a vendedores” si aún le debes al vendedor.
        </p>
      ) : null}
      {gg ? (
        <p role="status" className={`rounded-xl px-4 py-3 text-sm font-semibold ${gg === "0" ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800"}`}>
          {gg === "0" ? "No se generó ninguna guía." : gg === "1" ? "Se generó 1 guía." : `Se generaron ${gg} guías.`}
          {gi && /^[0-9,]+$/.test(gi) ? <> <a href={`/admin/pedidos/guias?ids=${gi}`} className="underline">Descargar{gg === "1" ? "la" : "las todas"} en un PDF</a> y pégalas a los paquetes; luego marca cada pedido como despachado.</> : null}
          {gr ? ` Quedaron ${gr} más listas para guía: márcalas y repite el paso.` : ""}
        </p>
      ) : null}
      {ge ? <p role="alert" className="rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">Guías que no se pudieron generar: {ge}</p> : null}
      {nb ? (
        <p role="alert" className="rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">
          No se eliminaron <span className="font-mono">{nb}</span>: todavía le debes el pago al revendedor (márcalo como pagado primero) o tienen una guía de Skydropx activa (cancélala primero).
        </p>
      ) : null}
      {ok ? (
        <p role="status" className="rounded-xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-800">
          Pedido <span className="font-mono">{ok}</span> {g === "1" ? "con guía generada: descarga la etiqueta, pégala al paquete y luego márcalo como despachado." : g === "2" ? "con la guía actualizada." : g === "3" ? "con la verificación guardada." : g === "4" ? "creado. Ya aparece abajo: los siguientes pasos y avisos los manejas desde ahí." : g === "20" ? "creado como encargo. Cuando el par llegue a Estados Unidos, sube ahí mismo las fotos." : g === "21" ? "en Estados Unidos, con sus fotos." : g === "22" ? "enviado a nuestro punto." : g === "23" ? "en Colombia, con sus fotos." : g === "24" ? "con las fotos guardadas." : g === "25" ? "pagado completo: ya puedes generar la guía o entregarlo." : g === "27" ? "con quién lo vendió guardado." : g === "26" ? "de vuelta en el paso anterior. No se le avisó nada al cliente." : g === "9" && cp ? `con los datos de envío copiados de ${cp}. Revísalos en el pedido; si ya tiene el código postal, abajo te sale el botón para generar la guía.` : g === "9" ? "con los datos de envío guardados. Si ya tienes el código postal, abajo te sale el botón para generar la guía." : g === "8" ? "con la guía cancelada en Skydropx: ya puedes generarla de nuevo." : g === "5" ? (opened && payoutDue(opened) ? "entregado. Falta pagarle a quien lo vendió: queda en “Pagar a vendedores”." : "entregado: se archivó solo. Lo encuentras en “Archivados”.") : g === "10" ? "con el correo del cliente guardado. Todavía no se le mandó nada: los avisos salen al verificar, enviar fotos o despachar. Si ese paso ya pasó, ábrelo y usa “¿No le llegó? Reenviar el aviso”." : g === "13" ? "con el aviso de «está por llegar» enviado al cliente." : g === "11" ? "con el aviso reenviado al correo del cliente." : g === "12" ? "con las fotos de la verificación enviadas al correo del cliente." : g === "6" ? "con el pago al vendedor actualizado." : g === "7" ? "confirmado al revendedor: le llegó el aviso al panel y al celular con la dirección del punto de verificación." : "actualizado."}
          {s === "1" ? (m === "1" ? " También le mandamos el correo." : " No se pudo mandar el correo (sin correo registrado o sin configurar): el aviso del panel sí le llegó.") : m === "1" ? " Le avisamos al cliente por correo." : m === "0" ? " No se pudo enviar el correo al cliente: avísale por WhatsApp." : m === "sin" ? " Quedó sin correo del cliente: no se le mandó aviso. Pásale el enlace de seguimiento por el chat." : ""}
        </p>
      ) : null}

      {!configured || (credits && credits.balance < 60000) ? (
        <p role="status" className="rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">
          {!configured ? "Los pagos en línea no están conectados. " : ""}{credits && credits.balance < 60000 ? `Quedan ${formatPrice(credits.balance)} en Skydropx: recarga antes de generar más guías.` : ""}
        </p>
      ) : null}

      <form id="buscar" action="/admin/pedidos#buscar" role="search" className="scroll-mt-36">
        <label htmlFor="buscar-pedido" className="sr-only">Buscar un pedido</label>
        <div className="flex gap-2">
          <input id="buscar-pedido" name="q" type="search" defaultValue={query} enterKeyHint="search" autoComplete="off" maxLength={80} placeholder="Par, cliente, celular, ciudad o referencia" className={`${inputCls} min-w-0 flex-1`} />
          <button type="submit" className={btnPrimary}>Buscar</button>
        </div>
        {query ? (
          <p className="mt-2 text-sm">
            <strong>{rows.length}</strong> {rows.length === 1 ? "pedido" : "pedidos"} con “{query}”{filter === "todos" ? ", contando los archivados" : ` en “${FILTERS.find(([k]) => k === filter)?.[1]}”`}.{" "}
            <Link href="/admin/pedidos" className="font-semibold underline">Quitar la búsqueda</Link>
          </p>
        ) : null}
      </form>

      <nav aria-label="Filtrar" className="-mx-4 flex gap-2 overflow-x-auto px-4 text-sm font-semibold [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
        {FILTERS.map(([k, label]) => ({ k, label, n: all.filter((o) => (k === "todos" ? !isArchived(o) : inFilter(o, k))).length })).filter(({ k, n }) => n > 0 || k === filter || k === "por-despachar" || k === "todos").map(({ k, label, n }) => (
          <Link key={k} href={filterHref(k)} aria-current={filter === k ? "true" : undefined} className={`shrink-0 rounded-full px-4 py-2.5 ${filter === k ? "bg-ink text-white" : "border border-line hover:border-ink"}`}>
            {label} <span className={filter === k ? "" : "text-muted"}>{n}</span>
          </Link>
        ))}
      </nav>

      {filter === "archivados" && archivedCount > 0 ? (
        <details className={`${cardCls} p-4 text-sm`}>
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-muted">Eliminar todos los archivados ({archivedCount})</summary>
          <form action={deleteArchivedOrders} className="mt-3 space-y-2">
            <p>
              Se eliminan <strong>los {archivedCount} pedidos entregados</strong> de esta lista <strong>para siempre</strong>, con sus fotos de recepción. No se puede deshacer, y dejan de contar en las ventas y los totales. Si prefieres borrar solo algunos, ábrelos uno por uno.
            </p>
            <button type="submit" className="rounded-full bg-accent px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white">Sí, eliminar los {archivedCount} archivados</button>
          </form>
        </details>
      ) : null}

      {rows.length === 0 ? (
        <div className={`${cardCls} px-6 py-14 text-center text-sm text-muted`}>{query ? `Ningún pedido tiene “${query}”${filter === "todos" ? "" : " en esta vista: prueba en “Todos”"}. Revisa cómo está escrito o prueba con menos palabras.` : filter === "todos" ? (archivedCount > 0 ? "No hay pedidos activos. Los entregados están en “Archivados”." : "Sin pedidos todavía.") : filter === "archivados" ? "Aún no hay pedidos entregados." : "No hay pedidos en esta vista."}</div>
      ) : (
        <>
        {/* La clave cambia cuando cambia la lista: así la cuenta de marcados arranca limpia después de eliminar. */}
        <OrderBulkBar key={`${rows.length}:${rows[0]?.id ?? 0}:${rows[rows.length - 1]?.id ?? 0}`} deleteAction={deleteSelectedOrders} guidesAction={sky ? generateSelectedGuides : null} deliverAction={deliverAndNotify} deliverQuietAction={deliverQuietly} formId="borrar-seleccion" total={rows.length} carrier={CARRIER_LABEL} credits={credits?.balance ?? null} />
        <ul className="space-y-2">
          {rows.map((o) => {
            const step = nextStep(o);
            const st = STATUS[o.status];
            const isPaid = o.status === "pagado";
            const resendKind = currentMailKind(o);
            const late48 = isPaid && isLateOrder(o);
            const pickBox = <input type="checkbox" name="ids" value={o.id} form="borrar-seleccion" data-paid={isPaid ? "1" : "0"} data-guide={o.skyShipmentId && o.skyShipmentId !== "pending" && o.labelUrl ? "1" : "0"} data-ready={sky && !guideBlock(o) ? "1" : "0"} data-way={isPaid && o.fulfillment === "despachado" ? "1" : "0"} aria-label={`Seleccionar el pedido ${o.reference}`} title="Seleccionar (generar o descargar guías, o eliminar)" className="mt-1 h-4 w-4 shrink-0 accent-accent" />;
            if (o !== opened) {
              return (
                <li key={o.id} id={o.reference} className={`${cardCls} flex min-w-0 scroll-mt-36 flex-wrap items-center gap-x-3 pl-3.5 transition hover:border-muted sm:pl-4`}>
                  {pickBox}
                  <Link href={`${viewHref}&p=${o.reference}#${o.reference}`} className={`flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 sm:gap-4 ${isPaid && o.fulfillment === "despachado" ? "max-sm:min-w-[80%]" : ""}`}>
                    {o.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={o.image} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg bg-paper object-contain p-1" />
                    ) : <span className="h-12 w-12 shrink-0 rounded-lg bg-line" aria-hidden="true" />}
                    <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1.5 sm:flex-row sm:items-center sm:justify-between">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{o.brand} {o.productName}{o.size && o.size !== "Única" ? ` · ${o.size}` : ""}</span>
                        <span className="block truncate text-sm text-muted">{[o.buyerName, o.buyerCity].filter(Boolean).join(" · ")} · <span className={late48 ? "font-semibold text-accent" : ""}>{ago(o.encBalanceAt ?? o.paidAt ?? o.createdAt)}</span></span>
                      </span>
                      <span className={`w-fit shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${step.mine ? "bg-amber-100 text-amber-900" : "bg-line text-muted"}`}>{step.text}</span>
                    </span>
                  </Link>
                  {isPaid && o.fulfillment === "despachado" ? <DeliveredButton row id={o.id} pickup={o.delivery === "recogida"} buyer={o.buyerName.split(" ")[0]} hasEmail={Boolean(o.buyerEmail)} notifyAction={deliverAndNotify} quietAction={deliverQuietly} /> : null}
                </li>
              );
            }
            return (
              <li key={o.id} id={o.reference} className={`${cardCls} min-w-0 scroll-mt-36 p-4 ring-1 ring-ink/40 sm:p-5`}>
                <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-paper px-3.5 py-2.5">
                  <p className="mr-auto text-sm"><span className="text-muted">Lo que sigue: </span><strong>{step.text}</strong></p>
                  <Link href={`${viewHref}#${o.reference}`} className="shrink-0 text-sm font-semibold text-muted underline hover:text-ink">Cerrar</Link>
                  {isPaid && o.fulfillment === "despachado" ? <DeliveredButton id={o.id} pickup={o.delivery === "recogida"} buyer={o.buyerName.split(" ")[0]} hasEmail={Boolean(o.buyerEmail)} notifyAction={deliverAndNotify} quietAction={deliverQuietly} /> : null}
                </div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-3">
                    {pickBox}
                    <div className="min-w-0">
                      <p className="font-semibold">{o.brand} {o.productName}</p>
                      <p className="text-xs text-muted">
                        {o.size && o.size !== "Única" ? `Talla ${o.size} · ` : ""}{o.condition} · <span className="font-mono">{o.reference}</span> · {ago(o.paidAt ?? o.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{formatPrice(o.amount)}</strong>
                    <span className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${encargoOpen(o) ? STATUS.pendiente.cls : st.cls}`}>{encargoOpen(o) ? "Abonado" : st.label}</span>
                    {isPaid && o.encStep ? <span className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${ENCARGO_CLS[o.encStep]}`}>{ENCARGO_LABEL[o.encStep]}</span> : null}
                    {isPaid && !encargoOpen(o) ? <span className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${FULFILLMENT_CLS[o.fulfillment]}`}>{FULFILLMENT_LABEL[o.fulfillment]}</span> : null}
                    {manualChannel(o.paymentMethod) ? <span className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white ${manualChannel(o.paymentMethod) === "Instagram" ? "bg-fuchsia-600" : "bg-emerald-700"}`}>{manualChannel(o.paymentMethod)}</span> : null}
                    {sellerMissing(o) ? <span className="rounded-full bg-paper px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted ring-1 ring-line">Falta anotar quién vendió</span> : null}
                    {late48 ? <span className="rounded-full bg-accent px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">Atrasado</span> : null}
                    {isPaid && o.sellerDroppedAt && ["", "por_preparar", "hacia_verificacion"].includes(o.fulfillment) ? <span className="rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">Vendedor ya lo dejó · {ago(o.sellerDroppedAt)}</span> : null}
                    {isPaid && o.sellerId && !o.sellerConfirmedAt && !manualChannel(o.paymentMethod) ? <span className="rounded-full bg-amber-500 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">Sin confirmar al revendedor</span> : null}
                  </div>
                </div>
                <p className="mt-2 break-words text-sm">
                  {[o.buyerName, o.buyerCity].filter(Boolean).join(" · ")} · {o.buyerEmail ? <a className="underline" href={`mailto:${o.buyerEmail}`}>{o.buyerEmail}</a> : <span className="text-muted">sin correo</span>}
                  {o.buyerPhone ? <> · <a className="underline" target="_blank" rel="noreferrer" href={`https://wa.me/57${o.buyerPhone.replace(/\D/g, "").slice(-10)}`}>{o.buyerPhone}</a></> : null}
                  {o.paymentMethod ? <span className="text-muted"> · {o.paymentMethod}</span> : null}
                  {o.shipFee > 0 ? <span className="text-muted"> · incluye {formatPrice(o.shipFee)} de envío</span> : null}
                  {o.fee > 0 ? <span className="text-muted"> · incluye {formatPrice(o.fee)} de costo de pago</span> : null}
                  {o.discount > 0 ? <span className="text-muted"> · crédito {formatPrice(o.discount)} ({o.creditCode})</span> : null}
                </p>
                {isPaid && (!o.buyerEmail || manualChannel(o.paymentMethod)) ? <div className="mt-2"><OrderEmailForm orderId={o.id} email={o.buyerEmail} /></div> : null}
                {o.source ? (
                  <p className="mt-1.5 text-xs">
                    <span className="rounded-full bg-sky-100 px-2.5 py-1 font-semibold text-sky-900">Llegó por: {sourceLabel(o.source)}</span>
                  </p>
                ) : null}
                {o.delivery === "recogida" ? (
                  <p className="mt-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <span className="text-[11px] font-semibold uppercase tracking-wider">Entrega </span>
                    <strong>Recoge en el punto de verificación</strong> · no hay guía ni envío. Al pasar a <strong>Despachado</strong> se le avisa que está listo para recoger.
                    {pickupNameOf(o.shipNotes) ? (
                      <span className="mt-1 block">
                        Recoge: <strong>{pickupNameOf(o.shipNotes)}</strong>{o.shipDocument ? <> · CC <strong>{o.shipDocument}</strong></> : null} · pedir la cédula al entregar
                      </span>
                    ) : <span className="mt-1 block text-xs">Pedido sin datos de quien recoge: pídeselos por WhatsApp.</span>}
                  </p>
                ) : o.shipAddress ? (
                  <p className="mt-1.5 rounded-lg bg-paper px-3 py-2 text-sm">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Enviar a </span>
                    {shippingLine({ department: o.shipDepartment, city: o.buyerCity, address: o.shipAddress, complement: o.shipComplement })}
                    {o.shipDocument ? <span className="text-muted"> · CC {o.shipDocument}</span> : null}
                    {o.shipNotes ? <span className="block text-xs text-muted">Indicaciones: {o.shipNotes}</span> : null}
                    <Link href={`/admin/pedidos/nuevo?de=${o.reference}`} className="mt-1 block text-xs font-semibold underline">Crear otro pedido con estos datos de envío</Link>
                  </p>
                ) : null}

                {isPaid && o.encStep ? <EncargoPanel order={o} usaPhotos={usaPhotos.get(o.id) ?? []} coPhotos={photos.get(o.id) ?? []} /> : null}

                {/* Ya despachado o con una guía escrita a mano: la dirección ya no hace falta. */}
                {isPaid && manualChannel(o.paymentMethod) && o.delivery !== "recogida" && !o.skyShipmentId && !o.tracking && !["despachado", "entregado"].includes(o.fulfillment) ? (
                  <details className={`mt-3 rounded-lg border ${o.shipAddress ? "border-line" : "border-amber-400/70"}`}>
                    <summary className={`cursor-pointer px-3 py-2 text-xs font-semibold uppercase tracking-wider ${o.shipAddress ? "text-muted" : ""}`}>
                      {o.shipAddress ? "Cambiar los datos de envío" : "Agregar los datos de envío (para generar la guía)"}
                    </summary>
                    {(() => {
                      // Primero los pedidos del mismo cliente (mismo celular o nombre); no se ofrece la dirección que ya tiene.
                      const options = shipSources
                        .filter((x) => x.id !== o.id && !(x.shipAddress === o.shipAddress && x.buyerCity === o.buyerCity && x.shipDepartment === o.shipDepartment))
                        .map((x) => ({ x, same: sameBuyer(x, o) }))
                        .sort((a, b) => Number(b.same) - Number(a.same));
                      if (options.length === 0) return null;
                      return (
                        <form action={copyShipping} className="space-y-2 border-t border-line bg-paper p-3">
                          <input type="hidden" name="id" value={o.id} />
                          <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
                            Copiar los datos de envío de otro pedido
                            <select name="from" required defaultValue={options[0].same ? options[0].x.id : ""} className={`${inputCls} mt-1 block w-full normal-case tracking-normal`}>
                              <option value="" disabled>Elige el pedido…</option>
                              {options.map(({ x, same }) => (
                                <option key={x.id} value={x.id}>{same ? "Mismo cliente · " : ""}{[x.buyerName, x.buyerCity, x.shipAddress].filter(Boolean).join(" · ")} ({x.reference})</option>
                              ))}
                            </select>
                          </label>
                          <div className="flex flex-wrap items-center gap-3">
                            <button type="submit" className={btnPrimary}>Copiar datos de envío</button>
                            <p className="text-xs text-muted">Trae el celular de quien recibe, la dirección, la cédula, el código postal y las indicaciones{o.shipAddress ? ", y reemplaza los que tiene este pedido" : ""}. El otro pedido no se toca y no se le avisa nada al cliente.</p>
                          </div>
                        </form>
                      );
                    })()}
                    <form action={saveShipping} className="space-y-3 border-t border-line p-3">
                      <input type="hidden" name="id" value={o.id} />
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Celular de quien recibe
                        <input name="phone" defaultValue={o.buyerPhone} inputMode="tel" required autoComplete="off" maxLength={20} placeholder="3001234567" className={`${inputCls} mt-1 block w-full normal-case tracking-normal sm:w-64`} />
                      </label>
                      <ShippingFields idPrefix={`env-${o.id}`} defaults={{ department: o.shipDepartment, city: o.buyerCity, address: o.shipAddress, complement: o.shipComplement, document: o.shipDocument, notes: o.shipNotes, postal: o.shipPostal }} />
                      <div className="flex flex-wrap items-center gap-3">
                        <button type="submit" className={btnPrimary}>Guardar datos de envío</button>
                        <p className="text-xs text-muted">Al guardarlos aparece el botón para generar la guía de Skydropx. No se le avisa nada al cliente.</p>
                      </div>
                    </form>
                  </details>
                ) : null}

                {isPaid && !encargoOpen(o) && sky && o.shipAddress && o.delivery !== "recogida" && !o.skyShipmentId && o.fulfillment !== "entregado" && !(manualChannel(o.paymentMethod) && o.tracking) ? (
                  <form action={generateGuide} className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-line p-3">
                    <input type="hidden" name="id" value={o.id} />
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Código postal de entrega
                      <input name="postal" defaultValue={o.shipPostal} inputMode="numeric" maxLength={8} required autoComplete="off" placeholder="Ej: 050021" className={`${inputCls} mt-1 block w-40 normal-case tracking-normal`} />
                    </label>
                    <button type="submit" className={btnPrimary}>Generar guía {CARRIER_LABEL}</button>
                    <p className="basis-full text-xs text-muted">Cotiza solo con {CARRIER_LABEL}, descuenta el costo de tus créditos de Skydropx y guarda el número de guía y la etiqueta. Tarda unos segundos.</p>
                  </form>
                ) : null}
                {isPaid && o.skyShipmentId ? (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-paper px-3 py-2 text-sm">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Guía Skydropx</span>
                    {o.skyShipmentId === "pending" ? (
                      <span className="text-muted">Generándose… recarga en unos segundos. Si lleva minutos así, revisa en Skydropx y pega la guía a mano abajo.</span>
                    ) : (
                      <>
                        <strong className="font-mono">{o.tracking || "pendiente"}</strong>
                        {o.shipCost > 0 ? <span className="text-muted">costó {formatPrice(o.shipCost)}</span> : null}
                        {o.skyStatus ? <span className="rounded-full bg-line px-2.5 py-0.5 text-xs font-semibold">{skyStatusLabel(o.skyStatus)}{o.trackedAt ? ` · ${ago(o.trackedAt)}` : ""}</span> : null}
                        {o.labelUrl ? (
                          <a href={o.labelUrl} target="_blank" rel="noreferrer" className="font-semibold text-accent underline">Descargar etiqueta (PDF)</a>
                        ) : null}
                        {!o.tracking || !o.labelUrl ? (
                          <form action={refreshGuide}>
                            <input type="hidden" name="id" value={o.id} />
                            <button type="submit" className="text-xs font-semibold underline">Actualizar guía</button>
                          </form>
                        ) : null}
                        {o.fulfillment !== "entregado" && !["picked_up", "in_transit", "last_mile", "delivered"].includes(o.skyStatus) ? (
                          <form action={cancelOrderGuide}>
                            <input type="hidden" name="id" value={o.id} />
                            <button type="submit" className="text-xs font-semibold text-accent underline">Cancelar guía</button>
                          </form>
                        ) : null}
                      </>
                    )}
                  </div>
                ) : null}

                {isPaid && !encargoOpen(o) ? (
                  <details className="mt-3 rounded-lg border border-line" open={isToShip(o.fulfillment) && !isVerified(o.verifChecks)}>
                    <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Verificación del par</span>
                      {isVerified(o.verifChecks) ? (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">Verificado · {o.verifChecks.length}/{VERIF_CHECKS.length} puntos</span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{o.verifChecks.length > 0 ? `${o.verifChecks.length}/${VERIF_CHECKS.length} puntos, falta lo obligatorio` : "Sin verificar"}</span>
                      )}
                      {o.verifBy && o.verifAt ? <span className="text-xs text-muted">{o.verifBy} · {ago(o.verifAt)}</span> : null}
                      {(photos.get(o.id) ?? []).length > 0 ? <span className="text-xs text-muted">{(photos.get(o.id) ?? []).length} foto{(photos.get(o.id) ?? []).length === 1 ? "" : "s"}</span> : null}
                    </summary>
                    <div className="space-y-3 border-t border-line p-3">
                      {(photos.get(o.id) ?? []).length > 0 ? (
                        <ul className="flex flex-wrap gap-2">
                          {(photos.get(o.id) ?? []).map((pid) => (
                            <li key={pid} className="relative">
                              <a href={`/admin/pedidos/foto/${pid}`} target="_blank" rel="noreferrer">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`/admin/pedidos/foto/${pid}`} alt="Foto de recepción" loading="lazy" className="h-20 w-20 rounded-lg border border-line object-cover" />
                              </a>
                              <form action={removePhoto} className="absolute -right-1.5 -top-1.5">
                                <input type="hidden" name="photo" value={pid} />
                                <input type="hidden" name="ref" value={o.reference} />
                                <button type="submit" aria-label="Borrar foto" className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-white hover:bg-accent">×</button>
                              </form>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <form action={verifyOrder} className="space-y-3">
                        <input type="hidden" name="id" value={o.id} />
                        <fieldset className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
                          <legend className="sr-only">Puntos de la verificación</legend>
                          {VERIF_CHECKS.map((c) => (
                            <label key={c.key} className="flex items-start gap-2 text-sm">
                              <input type="checkbox" name="check" value={c.key} defaultChecked={o.verifChecks.includes(c.key)} className="mt-0.5 h-4 w-4 flex-none accent-accent" />
                              <span>
                                <span className="font-semibold">{c.label}</span>
                                {REQUIRED_CHECKS.includes(c.key) ? <span className="text-accent"> *</span> : null}
                                <span className="block text-xs text-muted">{c.hint}</span>
                              </span>
                            </label>
                          ))}
                        </fieldset>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                            Nota de la verificación
                            <input name="note" defaultValue={o.verifNote} maxLength={300} autoComplete="off" placeholder="Solo la ves tú. Ej: cordones cambiados" className={`${inputCls} mt-1 normal-case tracking-normal`} />
                          </label>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                            Fotos de recepción (las ve el cliente)
                            <div className="mt-1 normal-case tracking-normal"><PhotoPicker room={MAX_PHOTOS - (photos.get(o.id) ?? []).length} /></div>
                          </div>
                        </div>
                        {o.sellerId ? (
                          <div className="grid grid-cols-1 gap-3 rounded-lg bg-paper p-3 sm:grid-cols-2">
                            <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                              Conclusión para el revendedor
                              <select name="result" defaultValue={o.verifResult} className={`${inputCls} mt-1 normal-case tracking-normal`}>
                                <option value="">Aún revisando</option>
                                {VERIF_RESULTS.map((r) => (
                                  <option key={r.key} value={r.key}>{r.label}</option>
                                ))}
                              </select>
                            </label>
                            <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                              Mensaje para el revendedor (lo ve él)
                              <input name="sellerNote" defaultValue={o.verifSellerNote} maxLength={400} autoComplete="off" placeholder="Ej: la caja llegó rota; réplica por la costura" className={`${inputCls} mt-1 normal-case tracking-normal`} />
                            </label>
                            <label className="flex items-center gap-2 text-xs text-muted sm:col-span-2">
                              <input type="checkbox" name="notifySeller" defaultChecked className="h-4 w-4 accent-accent" />
                              Avisarle al revendedor (en su panel): ve estas fotos, los puntos y la conclusión en vivo
                            </label>
                          </div>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-3">
                          <button type="submit" className={btnPrimary}>Guardar verificación</button>
                          <label className="flex items-center gap-2 text-xs text-muted">
                            <input type="checkbox" name="notify" defaultChecked className="h-4 w-4 accent-accent" />
                            Avisar al cliente por correo que su par fue verificado
                          </label>
                          <p className="text-xs text-muted"><span className="text-accent">*</span> obligatorios para darlo por verificado. Las fotos y los puntos los ven el revendedor dueño del par y el cliente (en la página de su pedido, cuando el par queda verificado). La nota de la verificación es solo tuya.</p>
                        </div>
                      </form>
                    </div>
                  </details>
                ) : null}

                {isPaid && !o.sellerId ? (
                  <details open={payoutDue(o) || sellerMissing(o)} className="mt-3 rounded-lg border border-line p-3">
                    <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Lo vendió</span>
                      <strong>{o.ownerKind === "vendedor" ? o.ownerName : sellerMissing(o) ? "Sin anotar todavía" : "La casa"}</strong>
                      {o.ownerKind === "vendedor" ? (
                        <>
                          <span>recibe <strong>{formatPrice(o.ownerPayout)}</strong></span>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PAYOUT_CLS[o.payoutStatus]}`}>{PAYOUT_LABEL[o.payoutStatus]}{o.payoutPaidAt ? ` · ${ago(o.payoutPaidAt)}` : ""}</span>
                        </>
                      ) : null}
                    </summary>
                    {o.ownerKind === "vendedor" ? (
                      <div className="mt-3 space-y-3 text-sm">
                        <p className="text-muted">Venta de la comunidad{o.ownerPhone ? ` · ${o.ownerPhone}` : " · sin celular anotado"}{o.ownerDocument ? ` · CC ${o.ownerDocument}` : ""}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          {waNumber(o.ownerPhone) && isToShip(o.fulfillment) ? <a className={btnGhost} target="_blank" rel="noreferrer" href={`https://wa.me/${waNumber(o.ownerPhone)}?text=${encodeURIComponent(sellerDropText(o))}`}>Pedirle el par por WhatsApp</a> : null}
                          <form action={savePayoutStatus}>
                            <input type="hidden" name="id" value={o.id} />
                            <input type="hidden" name="payout" value={o.payoutStatus === "pagado" ? "pendiente" : "pagado"} />
                            <button type="submit" className={payoutDue(o) ? btnPrimary : btnGhost}>{o.payoutStatus === "pagado" ? "Aún no le he pagado" : `Ya le pagué ${formatPrice(o.ownerPayout)}`}</button>
                          </form>
                        </div>
                      </div>
                    ) : null}
                    {o.payoutStatus === "pendiente" ? (
                      <details open={sellerMissing(o)} className="mt-3">
                        <summary className="cursor-pointer text-sm font-semibold underline">{sellerMissing(o) ? "Anotar quién lo vendió" : "Corregir quién lo vendió"}</summary>
                        <div className="mt-3"><OrderSellerForm key={`${o.id}:${o.ownerKind}:${o.ownerName}`} id={o.id} action={saveOrderSeller} options={sellers} price={o.amount} choice={o.ownerKind} start={{ name: o.ownerName, phone: o.ownerPhone, document: o.ownerDocument, payout: o.ownerPayout }} /></div>
                      </details>
                    ) : null}
                  </details>
                ) : null}

                {isPaid && o.sellerId ? (() => {
                  const info = payInfos.get(o.sellerId);
                  return (
                    <details open={(!o.sellerConfirmedAt && !manualChannel(o.paymentMethod)) || payoutDue(o)} className="mt-3 rounded-lg border border-line p-3">
                      <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Lo vendió</span>
                        <strong>{names.get(o.sellerId) ?? `Revendedor #${o.sellerId}`}</strong>
                        <span>recibe <strong>{formatPrice(o.payoutAmount)}</strong></span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PAYOUT_CLS[o.payoutStatus]}`}>{PAYOUT_LABEL[o.payoutStatus]}{o.payoutPaidAt ? ` · ${ago(o.payoutPaidAt)}` : o.payoutStartedAt ? ` · desde ${ago(o.payoutStartedAt)}` : ""}</span>
                      </summary>
                      {o.payoutStatus === "pendiente" ? (
                        <details className="mt-3">
                          <summary className="cursor-pointer text-sm font-semibold underline">¿Lo vendió otra persona? Cambiar</summary>
                          <div className="mt-3"><OrderSellerForm key={`${o.id}:${o.sellerId}`} id={o.id} action={saveOrderSeller} options={sellers} price={o.amount} choice="" start={{ userId: o.sellerId, payout: o.payoutAmount }} /></div>
                        </details>
                      ) : null}
                      <form action={confirmSellerOrder} className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-paper px-3 py-2 text-sm">
                        <input type="hidden" name="id" value={o.id} />
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Confirmación</span>
                        {o.sellerConfirmedAt ? (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">Confirmado · {ago(o.sellerConfirmedAt)}</span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">Sin confirmar</span>
                        )}
                        <label className="flex items-center gap-2 text-xs text-muted">
                          <input type="checkbox" name="email" defaultChecked className="h-4 w-4 accent-accent" />
                          También por correo
                        </label>
                        <button type="submit" className={btnPrimary}>{o.sellerConfirmedAt ? "Reenviar confirmación" : manualChannel(o.paymentMethod) ? "Mandarle la confirmación (opcional)" : "Confirmar pedido al revendedor"}</button>
                        <p className="basis-full text-xs text-muted">Le dice dónde dejar el par ({verificationPointLines().slice(0, 4).join(" · ")}…) y las tres reglas: el envío llega pago, la comisión si no pasa la verificación y el pago solo tras verificar.</p>
                      </form>
                      {info ? (
                        <p className="mt-2 rounded-lg bg-paper px-3 py-2 text-sm">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Consignar a </span>
                          <strong className="select-all">{payoutDestination(info, true)}</strong>
                          <span className="select-all"> · {info.holder} · CC/NIT {info.document}</span>
                        </p>
                      ) : (
                        <p className="mt-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">Este revendedor todavía no dejó sus datos de pago. Pídeselos: los agrega en Cuenta → Datos de pago.</p>
                      )}
                      <form action={savePayoutStatus} className="mt-2 flex flex-wrap items-end gap-3">
                        <input type="hidden" name="id" value={o.id} />
                        <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Estado del pago
                          <select name="payout" defaultValue={o.payoutStatus} className={`${selectAutoCls} mt-1 block normal-case tracking-normal`}>
                            {PAYOUT_STATUSES.map((st) => (
                              <option key={st} value={st}>{PAYOUT_LABEL[st]}</option>
                            ))}
                          </select>
                        </label>
                        <label className="flex items-center gap-2 pb-2.5 text-xs text-muted">
                          <input type="checkbox" name="notify" defaultChecked className="h-4 w-4 accent-accent" />
                          Avisar al revendedor
                        </label>
                        <button type="submit" className={btnPrimary}>Guardar pago</button>
                        <p className="basis-full text-xs text-muted">Pasa a “en proceso” al empezar la consignación y a “pagado” cuando ya la hiciste. El revendedor ve cada cambio en su panel; el pago tarda {PAYOUT_WINDOW}.</p>
                      </form>
                    </details>
                  );
                })() : null}

                {isPaid && !encargoOpen(o) && o.delivery !== "recogida" && !o.skyShipmentId && (isToShip(o.fulfillment) || (o.fulfillment === "despachado" && isMessenger(o))) ? (
                  <div className="mt-3 rounded-lg border border-line p-3 text-sm">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Entrega con mensajero de Pitsneakers</span>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {isToShip(o.fulfillment) ? (
                        <form action={saveFulfillment}>
                          <input type="hidden" name="id" value={o.id} />
                          <input type="hidden" name="step" value="despachado" />
                          <input type="hidden" name="carrier" value={DIRECT_CARRIER} />
                          <input type="hidden" name="tracking" value="" />
                          <input type="hidden" name="note" value={o.shipNote} />
                          <input type="hidden" name="notify" value="on" />
                          <button type="submit" className={btnPrimary}>1 · Salió el mensajero</button>
                        </form>
                      ) : null}
                      {isToShip(o.fulfillment) ? (
                        <form action={readyForPickup}>
                          <input type="hidden" name="id" value={o.id} />
                          <button type="submit" className={btnGhost}>Lo recoge en nuestro punto · ya está listo</button>
                        </form>
                      ) : (
                        <>
                          <form action={notifyArriving}>
                            <input type="hidden" name="id" value={o.id} />
                            <button type="submit" className={btnPrimary}>2 · Llega en unos minutos</button>
                          </form>
                          <form action={saveFulfillment}>
                            <input type="hidden" name="id" value={o.id} />
                            <input type="hidden" name="step" value="entregado" />
                            <input type="hidden" name="carrier" value={o.carrier} />
                            <input type="hidden" name="tracking" value={o.tracking} />
                            <input type="hidden" name="note" value={o.shipNote} />
                            <input type="hidden" name="notify" value="on" />
                            <button type="submit" className={btnGhost}>3 · Ya lo entregó</button>
                          </form>
                        </>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-muted">
                      {isToShip(o.fulfillment)
                        ? "Para pedidos que lleva nuestro mensajero, sin guía ni rastreo. Al tocar el botón 1 el pedido queda como despachado y al cliente le llega el correo de que ya salió. Si el cliente prefiere pasar por él, toca «Lo recoge en nuestro punto»: le llega el correo de que su par ya está listo para recoger, con la dirección."
                        : o.skyStatus === COURIER_NEAR
                          ? "Ya le avisaste que está por llegar. Cuando lo entregue, toca el botón 3: le llega el correo que pide la reseña."
                          : "Ya le llegó el correo de que salió. Toca el 2 cuando el mensajero esté cerca y el 3 cuando lo entregue (ese pide la reseña)."}
                      {o.buyerEmail ? null : " Este pedido no tiene correo del cliente: los pasos se guardan, pero no le llega ningún aviso."}
                    </p>
                  </div>
                ) : null}

                {isPaid && !encargoOpen(o) && o.delivery === "recogida" && (isToShip(o.fulfillment) || o.fulfillment === "despachado") ? (
                  <div className="mt-3 rounded-lg border border-line p-3 text-sm">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Recoge en nuestro punto</span>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {isToShip(o.fulfillment) ? (
                        <form action={readyForPickup}>
                          <input type="hidden" name="id" value={o.id} />
                          <button type="submit" className={btnPrimary}>1 · Ya está listo para recoger</button>
                        </form>
                      ) : (
                        <form action={saveFulfillment}>
                          <input type="hidden" name="id" value={o.id} />
                          <input type="hidden" name="step" value="entregado" />
                          <input type="hidden" name="carrier" value={o.carrier} />
                          <input type="hidden" name="tracking" value="" />
                          <input type="hidden" name="note" value={o.shipNote} />
                          <input type="hidden" name="notify" value="on" />
                          <button type="submit" className={btnPrimary}>2 · Ya lo recogió</button>
                        </form>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-muted">
                      {isToShip(o.fulfillment)
                        ? "Al tocar el botón le llega al cliente el correo de que su par ya está listo, con la dirección del punto y el botón para coordinar la hora por WhatsApp."
                        : "Ya le llegó el correo de que está listo para recoger. Cuando pase por él, toca el 2: le llega el correo que pide la reseña."}
                      {o.buyerEmail ? null : " Este pedido no tiene correo del cliente: los pasos se guardan, pero no le llega ningún aviso."}
                    </p>
                  </div>
                ) : null}

                {isPaid && !encargoOpen(o) ? (
                  <details open={o.fulfillment === "incidencia" || (isToShip(o.fulfillment) && Boolean(o.tracking))} className="mt-3 rounded-lg border border-line">
                  <summary className="cursor-pointer px-3 py-2.5 text-xs font-semibold uppercase tracking-wider text-muted">Cambiar el envío a mano (paso, transportadora, guía o nota)</summary>
                  <form action={saveFulfillment} className="grid grid-cols-1 gap-2 border-t border-line p-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.2fr_1.4fr_auto] lg:items-end">
                    <input type="hidden" name="id" value={o.id} />
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Paso del envío
                      <select name="step" defaultValue={isToShip(o.fulfillment) && o.tracking ? "despachado" : o.fulfillment || "por_preparar"} className={`${selectAutoCls} mt-1 block w-full normal-case tracking-normal`}>
                        {FULFILLMENT_STEPS.map((s) => (
                          <option key={s} value={s}>{FULFILLMENT_LABEL[s]}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Transportadora
                      <select name="carrier" defaultValue={o.carrier} className={`${selectAutoCls} mt-1 block w-full normal-case tracking-normal`}>
                        <option value="">—</option>
                        {CARRIERS.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Número de guía
                      <input name="tracking" defaultValue={o.tracking} maxLength={60} autoComplete="off" placeholder="Ej: 2203456789" className={`${inputCls} mt-1 normal-case tracking-normal`} />
                    </label>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Nota interna
                      <input name="note" defaultValue={o.shipNote} maxLength={300} autoComplete="off" placeholder="Solo la ves tú" className={`${inputCls} mt-1 normal-case tracking-normal`} />
                    </label>
                    <div className="flex flex-col gap-2 sm:col-span-2 lg:col-span-1">
                      <label className="flex items-center gap-2 text-xs text-muted">
                        <input type="checkbox" name="notify" defaultChecked className="h-4 w-4 accent-accent" />
                        Avisar al cliente por correo
                      </label>
                      <button type="submit" className={btnPrimary}>Guardar</button>
                    </div>
                    <p className="text-xs text-muted sm:col-span-2 lg:col-span-5">
                      {manualChannel(o.paymentMethod) ? <><strong>Venta por {manualChannel(o.paymentMethod)}:</strong> {o.shipAddress ? "genera la guía con el botón de Skydropx de arriba, o elige tú la transportadora y escríbela a mano" : "no tiene dirección guardada, así que elige tú la transportadora y escribe la guía a mano"}; el cliente la recibe en el correo de despachado{o.buyerEmail ? "" : " (este pedido no tiene correo: pásale la guía por el chat)"}. </> : null}
                      {o.delivery === "recogida" ? <><strong>Recogida en el punto:</strong> la transportadora y la guía no aplican; al guardar <strong>Despachado</strong> el cliente recibe el aviso de “listo para recoger”. </> : null}
                      El correo sale al pasar a <strong>En camino a verificación</strong>, <strong>Verificando y empacando</strong> (par recibido), <strong>Despachado</strong> (con la guía) o <strong>Entregado</strong> (pide la reseña). El aviso de <strong>verificado</strong> sale al guardar la verificación completa. Cliente:{" "}
                      <Link href={`/pedido/${o.reference}`} target="_blank" className="underline">ver lo que ve él</Link>
                      {o.shippedAt ? <span> · salió {ago(o.shippedAt)}</span> : null}
                    </p>
                  </form>
                  </details>
                ) : null}

                {isPaid ? (
                  <details className="mt-3 rounded-lg border border-line p-3 text-sm">
                    <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-muted">Correos enviados al cliente ({(mails.get(o.id) ?? []).length})</summary>
                    {(mails.get(o.id) ?? []).length > 0 ? (
                      <ul className="mt-1.5 space-y-1">
                        {(mails.get(o.id) ?? []).map((m, i) => (
                          <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                            <span className={m.ok ? "font-semibold text-emerald-700" : "font-semibold text-accent"}>{m.ok ? "✓" : "✕"} {ORDER_MAIL_LABEL[m.kind as OrderMailKind] ?? m.kind}</span>
                            <span className="text-xs text-muted">{mailWhen(m.createdAt)} · {m.recipient}</span>
                            {m.ok ? null : <span className="basis-full text-xs text-accent">No salió: {m.error || "error desconocido"}. Avísale por WhatsApp.</span>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-xs text-muted">Todavía no hay correos anotados en este pedido. El registro empezó el 4 de diciembre de 2026: los avisos anteriores no aparecen aquí.</p>
                    )}
                    <p className="mt-1.5 text-xs text-muted">✓ significa que el servicio de correo lo recibió para entregarlo; no confirma que el cliente lo haya abierto ni que no cayera en spam.</p>
                    {o.buyerEmail && resendKind ? (
                      <details className="mt-2 rounded-lg border border-line">
                        <summary className="cursor-pointer px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted">¿No le llegó? Reenviar el aviso</summary>
                        <form action={resendOrderMail} className="flex flex-wrap items-center gap-2 border-t border-line p-3">
                          <input type="hidden" name="id" value={o.id} />
                          <button type="submit" className={btnPrimary}>Reenviar «{ORDER_MAIL_LABEL[resendKind]}»</button>
                          <p className="basis-full text-xs text-muted">
                            Le llega ya mismo a <strong>{o.buyerEmail}</strong>{resendKind === "despachado" ? ", con la guía y las fotos de la verificación" : resendKind === "verificado" ? ", con las fotos de la verificación" : resendKind === "encargo_usa" || resendKind === "encargo_colombia" ? ", con las fotos de ese paso" : ""}. Úsalo si corregiste el correo o el cliente dice que no le llegó.
                          </p>
                        </form>
                        {resendKind !== "verificado" && !encargoOpen(o) && isVerified(o.verifChecks) && (photos.get(o.id) ?? []).length > 0 ? (
                          <form action={resendOrderMail} className="flex flex-wrap items-center gap-2 border-t border-line p-3">
                            <input type="hidden" name="id" value={o.id} />
                            <input type="hidden" name="what" value="fotos" />
                            <button type="submit" className={btnGhost}>Enviar las fotos de la verificación</button>
                            <p className="basis-full text-xs text-muted">Un correo aparte solo con las {(photos.get(o.id) ?? []).length} fotos del par verificado.</p>
                          </form>
                        ) : null}
                      </details>
                    ) : null}
                  </details>
                ) : null}

                <details className="mt-3 rounded-lg border border-line">
                  <summary className="cursor-pointer px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted">Eliminar este pedido</summary>
                  <form action={deleteOrder} className="space-y-2 border-t border-line p-3 text-sm">
                    <input type="hidden" name="id" value={o.id} />
                    <p>
                      Vas a eliminar <strong className="font-mono">{o.reference}</strong> ({o.brand} {o.productName}, {formatPrice(o.amount)}) <strong>para siempre</strong>, con sus fotos de recepción. No se puede deshacer.
                      {isPaid ? " Como está pagado, también deja de contar en las ventas y los totales." : ""}
                    </p>
                    <button type="submit" className="rounded-full bg-accent px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white">Sí, eliminar para siempre</button>
                  </form>
                </details>
              </li>
            );
          })}
        </ul>
        </>
      )}

      <details className="border-t border-line pt-5">
        <summary className="cursor-pointer text-sm font-semibold text-muted hover:text-ink">Números, créditos de guías y conexiones</summary>
        <div className="mt-5 space-y-4">
      <section className={`${cardCls} p-4 text-sm sm:p-5`}>
        <p className="font-semibold">
          Wompi: {configured ? (isWompiTest() ? "conectado en modo de PRUEBAS (no cobra dinero real)" : "conectado en producción") : "sin configurar (el botón “Comprar ahora” está oculto)"}
        </p>
        {!configured && <p className="mt-1 text-muted">Faltan las variables WOMPI_PUBLIC_KEY, WOMPI_INTEGRITY_SECRET y WOMPI_EVENTS_SECRET en Vercel.</p>}
        <p className="mt-2 text-muted">
          URL de eventos para el panel de Wompi: <code className="break-all rounded bg-paper px-1.5 py-0.5 text-xs text-ink">{base}/api/wompi/eventos</code>
        </p>
      </section>

      <section className={`${cardCls} p-4 text-sm sm:p-5`}>
        <p className="font-semibold">
          Skydropx ({CARRIER_LABEL}):{" "}
          {!sky ? "sin conectar" : credits ? (
            <>
              créditos disponibles <span className={credits.balance < 60000 ? "text-accent" : ""}>{formatPrice(credits.balance)}</span>
            </>
          ) : "conectado, pero no pude leer el saldo"}
        </p>
        {!sky ? (
          <p className="mt-1 text-muted">Faltan las variables SKYDROPX_CLIENT_ID y SKYDROPX_CLIENT_SECRET en Vercel (las sacas en Skydropx → Conexiones → API). Mientras tanto puedes pegar la guía a mano.</p>
        ) : (
          <p className="mt-1 text-muted">Cada guía se paga con estos créditos al generarla. Si se acaban, recarga en Skydropx.</p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Por despachar</p>
          <p className="font-display text-4xl tracking-wide text-accent">{toShip.length}</p>
          {late.length > 0 ? <p className="mt-1 text-xs font-semibold text-accent">{late.length} con más de {LATE_HOURS} h</p> : <p className="mt-1 text-xs text-muted">Al día</p>}
          {encargos.length > 0 ? <p className="mt-1 text-xs text-muted"><Link href="/admin/pedidos?f=encargos" className="underline">{encargos.length} {encargos.length === 1 ? "encargo" : "encargos"} en proceso</Link> · por cobrar {formatPrice(encargosOwed)}</p> : null}
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">En camino</p>
          <p className="font-display text-4xl tracking-wide">{inTransit}</p>
          {incidents > 0 ? <p className="mt-1 text-xs font-semibold text-accent">{incidents} con incidencia</p> : null}
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Pagados · total cobrado</p>
          <p className="font-display text-4xl tracking-wide">{paid.length}</p>
          <p className="mt-1 text-xs text-muted">{formatPrice(total)}</p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Sin pagar</p>
          <p className="font-display text-4xl tracking-wide">{all.filter((o) => o.status === "pendiente").length}</p>
        </div>
        <div className={`${cardCls} p-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Por pagar a vendedores</p>
          <p className="font-display text-4xl tracking-wide">{owed.length}</p>
          <p className="mt-1 text-xs text-muted">{formatPrice(owedTotal)}</p>
        </div>
      </div>

      {bySource.length > 0 ? (
        <section className={`${cardCls} p-4 text-sm sm:p-5`}>
          <p className="font-semibold">Ventas pagadas por anuncio o campaña</p>
          <p className="mt-1 text-xs text-muted">Cuenta a quien entró por un enlace etiquetado (anuncios de Meta, correos) y pagó en la página en los 30 días siguientes. Las ventas cerradas por WhatsApp o Instagram entran si, al crearlas en “Crear pedido de WhatsApp o Instagram”, escribes la “Ref. anuncio” que traía su mensaje.</p>
          <ul className="mt-3 space-y-1.5">
            {bySource.map((r) => (
              <li key={r.src} className="flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-1.5 first:border-t-0 first:pt-0">
                <span>{sourceLabel(r.src)}</span>
                <span className="tabular-nums text-muted">
                  <strong className="text-ink">{r.n}</strong> {r.n === 1 ? "venta" : "ventas"} · {formatPrice(r.total)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

        </div>
      </details>
    </div>
  );
}
