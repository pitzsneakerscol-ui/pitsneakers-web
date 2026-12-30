"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { btnGhost, btnPrimary } from "@/components/reseller/ui";

type Action = (fd: FormData) => Promise<void>;

function Choices({ quietAction, hasEmail, onClose }: { quietAction: Action; hasEmail: boolean; onClose: () => void }) {
  const { pending } = useFormStatus();
  if (pending) return <p role="status" className="text-sm font-semibold">Guardando…</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {hasEmail ? <button type="submit" className={`${btnPrimary} !px-4 !py-2`}>Sí, y avisarle por correo</button> : null}
      <button type="submit" formAction={quietAction} className={`${hasEmail ? btnGhost : btnPrimary} !px-4 !py-2`}>{hasEmail ? "Sí, sin avisarle" : "Sí, ya se entregó"}</button>
      <button type="button" onClick={onClose} className="px-3 py-2 text-sm font-semibold text-muted underline hover:text-ink">Cancelar</button>
    </div>
  );
}

/** Marca un pedido en camino como entregado desde la lista, sin abrirlo. Pide confirmar y deja elegir si se le avisa al cliente. */
export default function DeliveredButton({ row = false, id, pickup, buyer, hasEmail, notifyAction, quietAction }: { /** En la fila de la lista: en el celular el botón va debajo del nombre. */ row?: boolean; id: number; pickup: boolean; buyer: string; hasEmail: boolean; notifyAction: Action; quietAction: Action }) {
  const [open, setOpen] = useState(false);
  const label = pickup ? "Ya lo recogió" : "Ya se entregó";
  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={`${btnGhost} shrink-0 !px-3 !py-2 ${row ? "mr-3 max-sm:mb-3 max-sm:ml-[5.5rem] sm:mr-4" : ""}`}>{label}</button>
      {open ? (
        <form action={hasEmail ? notifyAction : quietAction} className="basis-full space-y-2.5 border-t border-line py-3 pr-4 text-sm">
          <input type="hidden" name="ids" value={id} />
          <p>
            ¿{buyer || "El cliente"} ya tiene su par?{" "}
            <span className="text-muted">{hasEmail ? "El correo le dice que quedó entregado y le pide la reseña." : "No tiene correo registrado, así que no le llega ningún aviso."}</span>
          </p>
          <Choices quietAction={quietAction} hasEmail={hasEmail} onClose={() => setOpen(false)} />
        </form>
      ) : null}
    </>
  );
}
