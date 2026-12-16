"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { verifyOrder } from "@/app/admin/pedidos/actions";
import { shrink } from "@/components/admin/PhotoPicker";
import { btnAccent, btnGhost } from "@/components/reseller/ui";
import { REQUIRED_CHECKS, VERIF_CHECKS, type VerifKey } from "@/lib/verification-shared";

/** Tope de una subida: el servidor recibe hasta 4 MB por envío. */
const MAX_UPLOAD_BYTES = 3_400_000;

interface Picked {
  file: File;
  url: string;
}

/**
 * Verificación rápida de un pedido: se toman o eligen las fotos (se van sumando), y un botón lo da por verificado y le avisa
 * al cliente. Los seis puntos quedan marcados; se desmarca solo lo que no aplique.
 * Con `verified` el par ya está verificado: solo se le agregan fotos (el cliente las ve en su pedido; no sale otro correo).
 */
export default function QuickVerifyForm({ orderId, room, saved, buyerHasEmail, verified = false }: { orderId: number; room: number; saved: number; buyerHasEmail: boolean; verified?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [checks, setChecks] = useState<VerifKey[]>(VERIF_CHECKS.map((c) => c.key));
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();

  // Las vistas previas ocupan memoria del navegador: se sueltan al salir de la pantalla.
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const left = room - picked.length;
  const complete = REQUIRED_CHECKS.every((k) => checks.includes(k));
  const hasPhoto = saved + picked.length > 0;

  async function onPick() {
    const list = [...(input.current?.files ?? [])];
    if (input.current) input.current.value = "";
    if (list.length === 0) return;
    const take = list.slice(0, Math.max(0, left));
    setBusy(true);
    setInfo("Preparando fotos…");
    try {
      const out = await Promise.all(take.map(shrink));
      let bytes = picked.reduce((s, p) => s + p.file.size, 0);
      const fit: Picked[] = [];
      for (const f of out) {
        if (bytes + f.size > MAX_UPLOAD_BYTES) break;
        bytes += f.size;
        const url = URL.createObjectURL(f);
        urls.current.push(url);
        fit.push({ file: f, url });
      }
      setPicked((p) => [...p, ...fit]);
      setInfo(
        fit.length < out.length
          ? "Son muchas fotos para una sola subida: guarda estas y sube el resto después."
          : take.length < list.length
            ? `Solo cabían ${take.length} más en este pedido.`
            : ""
      );
    } catch {
      setInfo("No pude leer alguna foto. Prueba con otra.");
    } finally {
      setBusy(false);
    }
  }

  function send(mode: "ok" | "fotos", resend = false) {
    const fd = new FormData();
    fd.set("id", String(orderId));
    fd.set("from", "verificaciones");
    fd.set("mode", mode);
    fd.set("notify", "on");
    if (resend) fd.set("resend", "on");
    // A un par ya verificado solo se le suman fotos: al revendedor ya se le avisó el resultado.
    if (!verified) fd.set("notifySeller", "on");
    checks.forEach((k) => fd.append("check", k));
    picked.forEach((p) => fd.append("photos", p.file));
    start(() => verifyOrder(fd));
  }

  const toggle = (k: VerifKey) => setChecks((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));

  return (
    <div className="space-y-3">
      {picked.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Fotos por subir">
          {picked.map((p, i) => (
            <li key={p.url} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Foto nueva ${i + 1}`} className="h-20 w-20 rounded-lg border border-dashed border-accent object-cover" />
              <button type="button" disabled={pending} onClick={() => setPicked((all) => all.filter((x) => x !== p))} aria-label={`Quitar la foto nueva ${i + 1}`} className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-white hover:bg-accent">×</button>
            </li>
          ))}
        </ul>
      ) : null}

      <label className={`flex min-h-16 cursor-pointer items-center justify-center gap-3 rounded-xl border-2 border-dashed px-4 py-4 text-center text-sm font-semibold transition focus-within:border-ink ${left <= 0 || pending ? "cursor-not-allowed border-line text-muted" : "border-line hover:border-ink"}`}>
        <input ref={input} type="file" accept="image/*" multiple onChange={onPick} disabled={left <= 0 || pending || busy} className="sr-only" />
        <span aria-hidden="true" className="text-2xl leading-none">＋</span>
        <span>
          {left <= 0 ? "Ya tiene el máximo de fotos" : picked.length > 0 ? "Agregar más fotos" : "Tomar o elegir fotos"}
          {left > 0 ? <span className="block text-xs font-normal text-muted">Caben {left} más · se reducen solas</span> : null}
        </span>
      </label>
      {info ? <p role="status" className="text-xs text-muted">{info}</p> : null}

      {verified ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {buyerHasEmail ? (
              <button type="button" disabled={pending || busy || !hasPhoto} onClick={() => send("fotos", true)} className={`${btnAccent} min-h-12 flex-1 basis-56`}>
                {pending ? "Enviando…" : picked.length > 0 ? "Guardar y enviárselas por correo" : "Enviarle las fotos por correo"}
              </button>
            ) : null}
            <button type="button" disabled={pending || busy || picked.length === 0} onClick={() => send("fotos")} className={`${buyerHasEmail ? btnGhost : `${btnAccent} flex-1 basis-56`} min-h-12`}>
              {buyerHasEmail ? "Solo guardar" : picked.length > 1 ? `Guardar ${picked.length} fotos` : "Guardar foto"}
            </button>
          </div>
          <p className="text-xs text-muted">
            {buyerHasEmail
              ? "Por correo le llegan todas las fotos de este par, las nuevas y las ya guardadas. “Solo guardar” las deja en la página de su pedido sin avisarle."
              : "Este pedido no tiene correo del cliente: las fotos quedan en la página de su pedido y le avisas por WhatsApp."}
          </p>
        </>
      ) : (
        <>
      <details className="rounded-lg border border-line text-sm">
        <summary className="cursor-pointer px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted">
          {checks.length} de {VERIF_CHECKS.length} puntos marcados · cambiar
        </summary>
        <fieldset className="grid grid-cols-1 gap-x-4 gap-y-2 border-t border-line p-3 sm:grid-cols-2">
          <legend className="sr-only">Puntos de la verificación</legend>
          {VERIF_CHECKS.map((c) => (
            <label key={c.key} className="flex items-start gap-2">
              <input type="checkbox" checked={checks.includes(c.key)} onChange={() => toggle(c.key)} disabled={pending} className="mt-0.5 h-4 w-4 flex-none accent-accent" />
              <span>
                <span className="font-semibold">{c.label}</span>
                {REQUIRED_CHECKS.includes(c.key) ? <span className="text-accent"> *</span> : null}
              </span>
            </label>
          ))}
        </fieldset>
      </details>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={pending || busy || !complete || !hasPhoto} onClick={() => send("ok")} className={`${btnAccent} min-h-12 flex-1 basis-56`}>
          {pending ? "Subiendo…" : buyerHasEmail ? "Verificado · avisar al cliente" : "Verificado"}
        </button>
        <button type="button" disabled={pending || busy || picked.length === 0} onClick={() => send("fotos")} className={`${btnGhost} min-h-12`}>
          Solo guardar fotos
        </button>
      </div>
      {!complete ? (
        <p className="text-xs text-accent">Sin autenticidad, estado o talla no se puede dar por verificado. Guarda las fotos y resuélvelo en el pedido completo.</p>
      ) : !hasPhoto ? (
        <p className="text-xs text-muted">Primero sube al menos una foto del par: es lo que ve el cliente.</p>
      ) : !buyerHasEmail ? (
        <p className="text-xs text-muted">Este pedido no tiene correo del cliente: al verificarlo te sale el botón para avisarle por WhatsApp.</p>
      ) : null}
        </>
      )}
    </div>
  );
}
