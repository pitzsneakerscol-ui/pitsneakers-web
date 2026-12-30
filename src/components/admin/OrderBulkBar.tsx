"use client";

import { useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { formatPrice } from "@/lib/format";
import { MAX_BULK_GUIDES } from "@/lib/order-guide-shared";
import { btnGhost, btnPrimary } from "@/components/reseller/ui";

type Action = (fd: FormData) => Promise<void>;
type Mode = "" | "eliminar" | "guias" | "entregados";

const dangerCls = "rounded-full bg-accent px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white disabled:opacity-50";

/** Botón de enviar que se bloquea mientras la acción corre (comprar varias guías tarda). */
function Submit({ label, working, className, formAction }: { label: string; working: string; className: string; formAction?: Action }) {
  const { pending } = useFormStatus();
  return <button type="submit" formAction={formAction} disabled={pending} className={className}>{pending ? working : label}</button>;
}

function Back({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  return pending ? null : <button type="button" onClick={onClick} className={`${btnGhost} !px-3 !py-1.5`}>No, volver</button>;
}

/**
 * Acciones sobre varios pedidos a la vez: generar sus guías de Skydropx, descargar las que ya existen en un solo PDF o
 * eliminarlos. Cada tarjeta de la lista trae una casilla enlazada a este formulario (atributo `form`), así que aquí solo se
 * cuenta cuántas están marcadas; comprar guías y eliminar piden confirmación antes de enviarse.
 */
export default function OrderBulkBar({
  deleteAction,
  guidesAction,
  deliverAction,
  deliverQuietAction,
  formId,
  total,
  carrier,
  credits,
}: {
  deleteAction: Action;
  /** null si Skydropx no está conectado: no se ofrecen las guías. */
  guidesAction: Action | null;
  /** Marcar entregados los que van en camino: con correo al cliente o sin avisar. */
  deliverAction: Action;
  deliverQuietAction: Action;
  formId: string;
  total: number;
  carrier: string;
  /** Saldo de créditos de Skydropx, si se pudo leer. */
  credits: number | null;
}) {
  const [mode, setMode] = useState<Mode>("");

  const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${formId}"]`)];
  // La selección vive en las casillas de la página: se lee de ahí cada vez que alguna cambia.
  const picked = useSyncExternalStore(
    (notify) => {
      const onChange = (e: Event) => {
        if (!(e.target instanceof HTMLInputElement) || e.target.getAttribute("form") !== formId) return;
        // Si cambia la selección, la confirmación se vuelve a pedir.
        setMode("");
        notify();
      };
      // Al enviarse, el formulario desmarca sus casillas sin avisar: se vuelve a contar justo después.
      const onReset = (e: Event) => {
        if (!(e.target instanceof HTMLFormElement) || e.target.id !== formId) return;
        setTimeout(() => {
          setMode("");
          notify();
        }, 0);
      };
      document.addEventListener("change", onChange);
      document.addEventListener("reset", onReset);
      return () => {
        document.removeEventListener("change", onChange);
        document.removeEventListener("reset", onReset);
      };
    },
    () => {
      const on = boxes().filter((b) => b.checked);
      const count = (key: string) => on.filter((b) => b.dataset[key] === "1").length;
      return `${on.length}:${count("paid")}:${count("guide")}:${count("ready")}:${count("way")}`;
    },
    () => "0:0:0:0:0"
  );
  const [n, paid, guides, ready, way] = picked.split(":").map(Number);

  // Las guías de los marcados, en el orden de la lista, en un solo PDF. Es una descarga: la página no cambia.
  const downloadGuides = () => {
    const ids = boxes().filter((b) => b.checked && b.dataset.guide === "1").map((b) => b.value);
    if (ids.length > 0) window.location.assign(`/admin/pedidos/guias?ids=${ids.join(",")}`);
  };

  const setAll = (checked: boolean) => {
    const list = boxes();
    for (const b of list) b.checked = checked;
    // Un solo aviso basta para volver a contar.
    list[0]?.dispatchEvent(new Event("change", { bubbles: true }));
    setMode("");
  };

  const plural = n === 1 ? "pedido" : "pedidos";
  const batch = Math.min(ready, MAX_BULK_GUIDES);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <button type="button" onClick={() => setAll(n < total)} className={`${btnGhost} !px-3 !py-1.5`}>
          {n < total ? (total === 1 ? "Seleccionar este pedido" : `Seleccionar los ${total} de esta lista`) : "Quitar la selección"}
        </button>
        <span>Marca varios para hacerles lo mismo a todos juntos.</span>
      </div>

      <form
        id={formId}
        action={deleteAction}
        // Solo se envía con uno de los botones de confirmación: un Enter sobre una casilla no debe eliminar ni comprar nada.
        onSubmit={(e) => {
          if (!(e.nativeEvent as SubmitEvent).submitter) e.preventDefault();
        }}
        className={n > 0 ? "fixed bottom-4 left-1/2 z-50 w-[min(94vw,52rem)] -translate-x-1/2 rounded-xl border border-line bg-paper-raised p-3 shadow-2xl ring-1 ring-black/10 sm:p-4" : "hidden"}
      >
        {mode === "eliminar" ? (
          <div className="space-y-3 text-sm">
            <p>
              Vas a eliminar <strong>{n} {plural}</strong> <strong>para siempre</strong>, con sus fotos de recepción. No se puede deshacer.
              {paid > 0 ? ` ${paid === 1 ? "Uno está pagado y deja" : `${paid} están pagados y dejan`} de contar en las ventas y los totales.` : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <Submit label={`Sí, eliminar ${n} ${plural} para siempre`} working="Eliminando…" className={dangerCls} />
              <Back onClick={() => setMode("")} />
            </div>
          </div>
        ) : mode === "guias" && guidesAction ? (
          <div className="space-y-3 text-sm">
            <p>
              Vas a comprar <strong>{batch} {batch === 1 ? "guía" : "guías"} de {carrier}</strong> con tus créditos de Skydropx{credits != null ? <> (tienes <strong>{formatPrice(credits)}</strong>)</> : null}. Cada una se cotiza y se descuenta al generarla; si los créditos no alcanzan para todas, las que falten te salen en un aviso.
              {ready > batch ? ` Van las primeras ${batch}; repite el paso para las otras ${ready - batch}.` : ""}
              {n > ready ? ` ${n - ready === 1 ? "El otro marcado no entra" : `Los otros ${n - ready} marcados no entran`}: ya tienen guía, o les falta la dirección, el celular o el código postal.` : ""}
            </p>
            <p className="text-xs text-muted">Puede tardar hasta un par de minutos. No cierres ni recargues esta página mientras tanto. Al cliente no se le avisa nada todavía.</p>
            <div className="flex flex-wrap gap-2">
              <Submit formAction={guidesAction} label={`Sí, generar ${batch} ${batch === 1 ? "guía" : "guías"}`} working="Generando guías…" className={`${btnPrimary} !px-4 !py-2`} />
              <Back onClick={() => setMode("")} />
            </div>
          </div>
        ) : mode === "entregados" ? (
          <div className="space-y-3 text-sm">
            <p>
              Vas a marcar <strong>{way} {way === 1 ? "pedido como entregado" : "pedidos como entregados"}</strong>. El correo le dice al cliente que quedó entregado y le pide la reseña.
              {n > way ? ` ${n - way === 1 ? "El otro marcado no cambia: no va" : `Los otros ${n - way} marcados no cambian: no van`} en camino.` : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <Submit formAction={deliverAction} label="Sí, y avisar por correo" working="Guardando…" className={`${btnPrimary} !px-4 !py-2`} />
              <Submit formAction={deliverQuietAction} label="Sí, sin avisar" working="Guardando…" className={`${btnGhost} !px-4 !py-2`} />
              <Back onClick={() => setMode("")} />
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p>
              <strong>{n} {plural}</strong> {n === 1 ? "seleccionado" : "seleccionados"}
              <span className="text-muted">
                {paid > 0 ? ` · ${paid} ${paid === 1 ? "pagado" : "pagados"}` : ""}
                {guidesAction ? ` · ${ready} ${ready === 1 ? "listo" : "listos"} para guía` : ""}
                {` · ${guides} con guía`}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setAll(false)} className={`${btnGhost} !px-3 !py-1.5`}>Quitar la selección</button>
              {way > 0 ? (
                <button type="button" onClick={() => setMode("entregados")} className={`${btnPrimary} !px-4 !py-2`}>
                  {way === 1 ? "Marcar entregado" : `Marcar ${way} entregados`}
                </button>
              ) : null}
              {guidesAction && (ready > 0 || way === 0) ? (
                <button type="button" onClick={() => setMode("guias")} disabled={ready === 0} className={`${btnPrimary} !px-4 !py-2`}>
                  {ready <= 1 ? "Generar guía" : `Generar ${ready} guías`}
                </button>
              ) : null}
              <button type="button" onClick={downloadGuides} disabled={guides === 0} className={`${way > 0 ? btnGhost : btnPrimary} !px-4 !py-2`}>
                {guides <= 1 ? "Descargar guía (PDF)" : `Descargar ${guides} guías (PDF)`}
              </button>
              <button type="button" onClick={() => setMode("eliminar")} className={dangerCls}>Eliminar seleccionados</button>
            </div>
          </div>
        )}
      </form>
    </>
  );
}
