import { saveBuyerEmail } from "@/app/admin/pedidos/actions";
import { btnPrimary, inputCls } from "@/components/reseller/ui";

/**
 * Agrega o corrige el correo del cliente en un pedido (ventas de WhatsApp o Instagram que se crearon sin correo).
 * Solo lo guarda: los avisos salen después, al verificar, enviar fotos o despachar.
 */
export default function OrderEmailForm({ orderId, email, from }: { orderId: number; email: string; from?: "verificaciones" }) {
  return (
    <details className={`rounded-lg border ${email ? "border-line" : "border-amber-400/70"}`}>
      <summary className={`cursor-pointer px-3 py-2 text-xs font-semibold uppercase tracking-wider ${email ? "text-muted" : ""}`}>
        {email ? "Cambiar el correo del cliente" : "Sin correo del cliente · agregarlo"}
      </summary>
      <form action={saveBuyerEmail} className="flex flex-wrap items-end gap-2 border-t border-line p-3">
        <input type="hidden" name="id" value={orderId} />
        {from ? <input type="hidden" name="from" value={from} /> : null}
        <label className="min-w-0 flex-1 basis-56 text-[11px] font-semibold uppercase tracking-wider text-muted">
          Correo del cliente
          <input name="email" type="email" required defaultValue={email} maxLength={120} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="cliente@correo.com" className={`${inputCls} mt-1 normal-case tracking-normal`} />
        </label>
        <button type="submit" className={btnPrimary}>Guardar correo</button>
        <p className="basis-full text-xs text-muted">Solo lo guarda, no le manda nada todavía. Con el correo puesto ya le llegan el aviso de verificado, las fotos y la guía.</p>
      </form>
    </details>
  );
}
