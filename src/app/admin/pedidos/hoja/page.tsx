import type { Metadata } from "next";
import Link from "next/link";
import { sheetStatus } from "@/lib/sales-sheet";
import { ago } from "@/lib/admin-shared";
import { btnGhost, btnPrimary, cardCls, inputCls, labelCls } from "@/components/reseller/ui";
import { saveSheetLink, sendPendingSales, unlinkSheet } from "./actions";

export const metadata: Metadata = { title: "Hoja de ventas" };
export const dynamic = "force-dynamic";

export default async function HojaVentasPage({ searchParams }: { searchParams: Promise<{ e?: string; ok?: string; h?: string; n?: string }> }) {
  const { e, ok, h, n } = await searchParams;
  const st = await sheetStatus();
  const done =
    ok === "1" ? `Hoja conectada${h ? `: ${h}` : ""}. Desde ahora cada venta pasa sola a la pestaña de su mes.`
    : ok === "2" ? (Number(n) > 0 ? `Listo: ${n} venta${n === "1" ? "" : "s"} enviada${n === "1" ? "" : "s"} a la hoja.` : "No había ventas pendientes por enviar.")
    : ok === "3" ? "Hoja desconectada: las ventas ya no se mandan. En la hoja no se borró nada."
    : "";

  return (
    <div className="space-y-6">
      <header>
        <Link href="/admin/pedidos" className="text-xs font-semibold uppercase tracking-wide text-muted underline">← Pedidos web</Link>
        <h1 className="mt-2 font-display text-4xl tracking-wide sm:text-5xl">Hoja de ventas</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Cada venta pagada (de la página, WhatsApp o Instagram) se escribe sola en tu hoja de Google, en la pestaña del mes. Si después le agregas la cédula, la ciudad o la despachas, la fila se completa sola. Lo que tú cambias a mano en la hoja (consignar, pago, totales) no se toca.
        </p>
      </header>

      {e ? <p role="alert" className="rounded-xl bg-accent/10 px-4 py-3 text-sm font-semibold text-accent">{e}</p> : null}
      {done ? <p role="status" className="rounded-xl border border-line bg-paper px-4 py-3 text-sm font-semibold">{done}</p> : null}

      <section className={`${cardCls} space-y-3 p-4 sm:p-5`}>
        <h2 className="text-sm font-semibold uppercase tracking-wider">Estado</h2>
        {st.connected ? (
          <>
            <p className="text-sm"><strong>Conectada.</strong> {st.pending > 0 ? `Hay ${st.pending} venta${st.pending === 1 ? "" : "s"} por enviar o completar.` : "No hay ventas pendientes."}</p>
            {st.last ? <p className="text-xs text-muted">Último envío: {ago(st.last.at)}{st.last.error ? ` · con error: ${st.last.error}` : ` · ${st.last.sent} venta${st.last.sent === 1 ? "" : "s"}`}</p> : null}
            <div className="flex flex-wrap gap-2">
              <form action={sendPendingSales}><button type="submit" className={btnPrimary}>Enviar pendientes ahora</button></form>
              <form action={unlinkSheet}><button type="submit" className={btnGhost}>Desconectar la hoja</button></form>
            </div>
          </>
        ) : (
          <p className="text-sm"><strong>Sin conectar.</strong> Las ventas se guardan aquí en el panel, pero todavía no pasan solas a la hoja. Pega abajo el enlace del programa de la hoja.</p>
        )}
      </section>

      <section className={`${cardCls} space-y-3 p-4 sm:p-5`}>
        <h2 className="text-sm font-semibold uppercase tracking-wider">{st.connected ? "Cambiar el enlace" : "Conectar la hoja"}</h2>
        <form action={saveSheetLink} className="space-y-3">
          <div>
            <label className={labelCls} htmlFor="url">Enlace del programa de la hoja</label>
            <input id="url" name="url" type="url" required autoComplete="off" placeholder="https://script.google.com/macros/s/…/exec" className={inputCls} />
            <p className="mt-1 text-[11px] text-muted">Sale en la hoja de Google: Extensiones → Apps Script → Implementar. Al guardar se prueba; si la hoja no responde, no se guarda. No lo compartas: quien lo tenga podría escribir filas en la hoja.</p>
          </div>
          <button type="submit" className={btnPrimary}>Probar y guardar</button>
        </form>
      </section>
    </div>
  );
}
