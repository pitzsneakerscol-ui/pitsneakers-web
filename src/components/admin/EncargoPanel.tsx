import type { ReactNode } from "react";
import type { CatalogOrder } from "@/lib/catalog-orders";
import { ENCARGO_STEPS, encargoBalance, encargoOpen, type EncargoStep } from "@/lib/encargo-shared";
import { shortDay } from "@/lib/fulfillment-shared";
import { formatPrice } from "@/lib/format";
import { waNumber } from "@/lib/admin-shared";
import { MAX_PHOTOS, REQUIRED_CHECKS, VERIF_CHECKS } from "@/lib/verification-shared";
import { siteConfig } from "@/config/site";
import { addEncargoPhotos, advanceEncargo, registerEncargoBalance, undoEncargoStep } from "@/app/admin/pedidos/encargo-actions";
import { removePhoto } from "@/app/admin/pedidos/actions";
import PhotoPicker from "@/components/admin/PhotoPicker";
import SubmitOnce from "@/components/admin/SubmitOnce";
import { selectAutoCls } from "@/components/reseller/ui";

const SHORT: Record<EncargoStep, string> = { pedido: "Pedido", usa: "Estados Unidos", aduana: "Enviado a nuestro punto", colombia: "Colombia", pagado: "Restante pagado" };

/** Mensaje de WhatsApp ya escrito para cada paso: lo manda el equipo a mano, con el enlace donde se ven las fotos. */
function waText(o: CatalogOrder): string {
  const link = `${siteConfig.siteUrl.replace(/\/$/, "")}/pedido/${o.reference}`;
  const hi = `Hola ${o.buyerName.split(" ")[0]} 👋`;
  const par = `${o.brand} ${o.productName}`.replace(/^(\S+) \1 /, "$1 ");
  const balance = encargoBalance(o);
  switch (o.encStep) {
    case "usa": return `${hi} Tu ${par} ya llegó a nuestro punto de verificación en Estados Unidos 🇺🇸 Aquí ves las fotos: ${link}`;
    case "aduana": return `${hi} Tu ${par} ya fue enviado a nuestro punto en Colombia ✈️ y está en proceso de aduana. Te aviso apenas llegue. Aquí ves en qué va: ${link}`;
    case "colombia": return `${hi} Tu ${par} ya está en nuestro punto de verificación en Colombia 🇨🇴 Aquí ves las fotos del par y de la caja: ${link}${balance > 0 ? ` Para enviártelo falta el restante: ${formatPrice(balance)}.` : ""}`;
    case "pagado": return `${hi} Recibimos el restante de tu ${par} ✅ Ya lo estamos alistando. Aquí ves en qué va: ${link}`;
    default: return `${hi} Recibimos tu abono y ya pedimos tu ${par} ✅ Aquí puedes ver en qué va tu encargo: ${link}`;
  }
}

function Notify({ o, children }: { o: CatalogOrder; children: ReactNode }) {
  if (!o.buyerEmail) return <p className="text-xs text-amber-900">Este encargo no tiene correo del cliente: agrégalo arriba o avísale con el botón de WhatsApp.</p>;
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      <input type="checkbox" name="notify" defaultChecked className="h-4 w-4 accent-accent" />
      {children}
    </label>
  );
}

function Photos({ o, ids, title }: { o: CatalogOrder; ids: number[]; title: string }) {
  if (ids.length === 0) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{title}</p>
      <ul className="mt-1.5 flex flex-wrap gap-2">
        {ids.map((pid, i) => (
          <li key={pid} className="relative">
            <a href={`/admin/pedidos/foto/${pid}`} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/admin/pedidos/foto/${pid}`} alt={`${title}, foto ${i + 1}`} loading="lazy" className="h-20 w-20 rounded-lg border border-line object-cover" />
            </a>
            {encargoOpen(o) ? (
              <form action={removePhoto} className="absolute -right-1.5 -top-1.5">
                <input type="hidden" name="photo" value={pid} />
                <input type="hidden" name="ref" value={o.reference} />
                <button type="submit" aria-label="Borrar foto" className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-white hover:bg-accent">×</button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** El recorrido de un encargo en la lista de pedidos: en qué paso va, lo que falta por pagar y el único botón del paso siguiente. */
export default function EncargoPanel({ order: o, usaPhotos, coPhotos }: { order: CatalogOrder; usaPhotos: number[]; coPhotos: number[] }) {
  const at = ENCARGO_STEPS.indexOf(o.encStep as EncargoStep);
  const balance = encargoBalance(o);
  const phone = waNumber(o.buyerPhone);
  const id = <input type="hidden" name="id" value={o.id} />;

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-line p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Encargo</span>
        <span>
          Abonó <strong>{formatPrice(o.encDeposit)}</strong> · {balance > 0 ? <>falta <strong className="text-accent">{formatPrice(balance)}</strong></> : o.encBalanceAt ? <>pagado completo{o.encBalanceMethod ? ` (${o.encBalanceMethod})` : ""}</> : "no debe nada"}
        </span>
      </div>
      <ol className="flex flex-wrap gap-1.5 text-xs">
        {ENCARGO_STEPS.map((k, i) => (
          <li key={k} aria-current={i === at ? "step" : undefined} className={`rounded-full px-2.5 py-1 font-semibold ${i < at || o.encStep === "pagado" ? "bg-emerald-100 text-emerald-800" : i === at ? "bg-ink text-white" : "bg-paper text-muted ring-1 ring-line"}`}>
            {i + 1}. {SHORT[k]}{i <= at && o.encDates[k] ? ` · ${shortDay(o.encDates[k]!)}` : ""}
          </li>
        ))}
      </ol>

      <Photos o={o} ids={usaPhotos} title="Fotos en Estados Unidos" />
      <Photos o={o} ids={coPhotos} title="Fotos en Colombia" />

      {o.encStep === "pedido" ? (
        <form action={advanceEncargo} className="space-y-3 rounded-lg bg-paper p-3">
          {id}<input type="hidden" name="to" value="usa" />
          <p className="font-semibold">¿Ya llegó a Estados Unidos? Sube las fotos.</p>
          <PhotoPicker room={MAX_PHOTOS - usaPhotos.length} />
          <Notify o={o}>Mandarle las fotos al cliente por correo</Notify>
          <SubmitOnce busy="Guardando…">Llegó a Estados Unidos</SubmitOnce>
        </form>
      ) : null}

      {o.encStep === "usa" ? (
        <form action={advanceEncargo} className="space-y-3 rounded-lg bg-paper p-3">
          {id}<input type="hidden" name="to" value="aduana" />
          <p className="font-semibold">¿Ya salió para Colombia?</p>
          <Notify o={o}>Avisarle al cliente que fue enviado a nuestro punto y pasa por la aduana</Notify>
          <SubmitOnce busy="Guardando…">Enviado a nuestro punto</SubmitOnce>
        </form>
      ) : null}

      {o.encStep === "aduana" ? (
        <form action={advanceEncargo} className="space-y-3 rounded-lg bg-paper p-3">
          {id}<input type="hidden" name="to" value="colombia" />
          <p className="font-semibold">¿Ya llegó a Colombia? Revísalo y sube las fotos del par, la caja y todo lo que trae.</p>
          <PhotoPicker room={MAX_PHOTOS - coPhotos.length} />
          <fieldset className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            <legend className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Verificación (desmarca lo que no aplique)</legend>
            {VERIF_CHECKS.map((c) => (
              <label key={c.key} className="flex items-center gap-2">
                <input type="checkbox" name="check" value={c.key} defaultChecked className="h-4 w-4 flex-none accent-accent" />
                <span>{c.label}{REQUIRED_CHECKS.includes(c.key) ? <span className="text-accent"> *</span> : null}</span>
              </label>
            ))}
          </fieldset>
          <Notify o={o}>Mandarle las fotos al cliente{balance > 0 ? ` y cobrarle el restante de ${formatPrice(balance)}` : ""}</Notify>
          <SubmitOnce busy="Guardando…">Llegó a Colombia</SubmitOnce>
        </form>
      ) : null}

      {o.encStep === "colombia" ? (
        <form action={registerEncargoBalance} className="space-y-3 rounded-lg bg-paper p-3">
          {id}
          <p className="font-semibold">¿Ya pagó el restante de {formatPrice(balance)}?</p>
          <p className="text-xs text-muted">Si paga en línea desde la página de su encargo, se marca solo. Si te pagó por fuera, regístralo aquí. Hasta entonces no se puede generar la guía ni despachar.</p>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
            ¿Por dónde pagó?
            <select name="method" defaultValue="Transferencia" className={`${selectAutoCls} mt-1 block normal-case tracking-normal`}>
              {["Transferencia", "Nequi", "Daviplata", "Efectivo", "Otro"].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <Notify o={o}>Avisarle al cliente que recibimos el restante</Notify>
          <SubmitOnce busy="Guardando…">Ya pagó el restante</SubmitOnce>
        </form>
      ) : null}

      {o.encStep === "pagado" && ["por_preparar", "preparando"].includes(o.fulfillment) ? <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900">Listo para despachar: genera la guía o entrégalo con los botones de abajo. Al despacharlo le llega el correo con el número de guía.</p> : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {phone ? <a href={`https://wa.me/${phone}?text=${encodeURIComponent(waText(o))}`} target="_blank" rel="noreferrer" className="text-xs font-semibold underline">Avisarle por WhatsApp (mensaje ya escrito)</a> : null}
        <a href={`/pedido/${o.reference}`} target="_blank" rel="noreferrer" className="text-xs font-semibold underline">Ver lo que ve el cliente</a>
      </div>

      {o.encStep === "usa" || o.encStep === "colombia" ? (
        <details className="rounded-lg border border-line">
          <summary className="cursor-pointer px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted">Agregar más fotos de este paso</summary>
          <form action={addEncargoPhotos} className="space-y-3 border-t border-line p-3">
            {id}
            <PhotoPicker room={MAX_PHOTOS - (o.encStep === "usa" ? usaPhotos : coPhotos).length} />
            <label className={`flex items-center gap-2 text-xs text-muted ${o.buyerEmail ? "" : "hidden"}`}>
              <input type="checkbox" name="notify" className="h-4 w-4 accent-accent" />
              Volver a mandarle el correo de este paso con todas las fotos
            </label>
            <SubmitOnce busy="Guardando…">Guardar fotos</SubmitOnce>
          </form>
        </details>
      ) : null}
      {encargoOpen(o) && at > 0 ? (
        <details>
          <summary className="cursor-pointer text-xs text-muted">Lo marqué por error</summary>
          <form action={undoEncargoStep} className="mt-2 flex flex-wrap items-center gap-3">
            {id}
            <button type="submit" className="text-xs font-semibold text-accent underline">Volver al paso “{SHORT[ENCARGO_STEPS[at - 1]]}”</button>
            <span className="text-xs text-muted">No le avisa nada al cliente; las fotos se quedan.</span>
          </form>
        </details>
      ) : null}
    </div>
  );
}
