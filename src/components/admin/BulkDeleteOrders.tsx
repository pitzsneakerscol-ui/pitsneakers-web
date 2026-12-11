"use client";

import { useState, useSyncExternalStore } from "react";
import { btnGhost } from "@/components/reseller/ui";

/**
 * Eliminar varios pedidos de una vez. Cada tarjeta de la lista trae una casilla enlazada a este formulario (atributo `form`),
 * así que aquí solo se cuenta cuántas están marcadas y se pide la confirmación antes de enviarlas.
 */
export default function BulkDeleteOrders({ action, formId, total }: { action: (fd: FormData) => Promise<void>; formId: string; total: number }) {
  const [confirming, setConfirming] = useState(false);

  const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${formId}"]`)];
  // La selección vive en las casillas de la página: se lee de ahí cada vez que alguna cambia.
  const picked = useSyncExternalStore(
    (notify) => {
      const onChange = (e: Event) => {
        if (!(e.target instanceof HTMLInputElement) || e.target.getAttribute("form") !== formId) return;
        // Si cambia la selección, la confirmación se vuelve a pedir.
        setConfirming(false);
        notify();
      };
      // Al enviarse, el formulario desmarca sus casillas sin avisar: se vuelve a contar justo después.
      const onReset = (e: Event) => {
        if (!(e.target instanceof HTMLFormElement) || e.target.id !== formId) return;
        setTimeout(() => {
          setConfirming(false);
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
      return `${on.length}:${on.filter((b) => b.dataset.paid === "1").length}`;
    },
    () => "0:0"
  );
  const [n, paid] = picked.split(":").map(Number);

  const setAll = (checked: boolean) => {
    const list = boxes();
    for (const b of list) b.checked = checked;
    // Un solo aviso basta para volver a contar.
    list[0]?.dispatchEvent(new Event("change", { bubbles: true }));
    setConfirming(false);
  };

  const plural = n === 1 ? "pedido" : "pedidos";

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <button type="button" onClick={() => setAll(n < total)} className={`${btnGhost} !px-3 !py-1.5`}>
          {n < total ? `Seleccionar los ${total} de esta lista` : "Quitar la selección"}
        </button>
        <span>Marca la casilla de cada pedido que quieras eliminar y bórralos de una vez.</span>
      </div>

      <form
        id={formId}
        action={action}
        className={n > 0 ? "fixed bottom-4 left-1/2 z-50 w-[min(94vw,46rem)] -translate-x-1/2 rounded-xl border border-line bg-paper-raised p-3 shadow-2xl ring-1 ring-black/10 sm:p-4" : "hidden"}
      >
        {confirming ? (
          <div className="space-y-3 text-sm">
            <p>
              Vas a eliminar <strong>{n} {plural}</strong> <strong>para siempre</strong>, con sus fotos de recepción. No se puede deshacer.
              {paid > 0 ? ` ${paid === 1 ? "Uno está pagado y deja" : `${paid} están pagados y dejan`} de contar en las ventas y los totales.` : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="rounded-full bg-accent px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white">Sí, eliminar {n} {plural} para siempre</button>
              <button type="button" onClick={() => setConfirming(false)} className={`${btnGhost} !px-3 !py-1.5`}>No, volver</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p>
              <strong>{n} {plural}</strong> {n === 1 ? "seleccionado" : "seleccionados"}
              {paid > 0 ? <span className="text-muted"> · {paid} {paid === 1 ? "pagado" : "pagados"}</span> : null}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setAll(false)} className={`${btnGhost} !px-3 !py-1.5`}>Quitar la selección</button>
              <button type="button" onClick={() => setConfirming(true)} className="rounded-full bg-accent px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white">Eliminar seleccionados</button>
            </div>
          </div>
        )}
      </form>
    </>
  );
}
