"use client";

import { useId, useState } from "react";
import { formatPrice } from "@/lib/format";
import type { SellerChoice, SellerOptions } from "@/lib/sale-shared";
import { inputCls, labelCls, selectAutoCls } from "@/components/reseller/ui";

const tabCls = (on: boolean) => `rounded-full border px-3.5 py-2 text-xs font-semibold transition ${on ? "border-ink bg-ink text-white" : "border-line bg-paper-raised hover:border-ink"}`;
const money = (v: string) => Number(v.replace(/\D/g, "")) || 0;

/** Lo que ya se sabe del vendedor de un pedido (al corregirlo). */
export interface SellerStart {
  name?: string;
  phone?: string;
  document?: string;
  payout?: number;
  userId?: number;
}

/**
 * Quién vendió el par. La mayoría de las ventas las cierra alguien de la comunidad por WhatsApp, tenga o no el par publicado:
 * por eso va primero escribir sus datos, y tener cuenta en la página es solo una ayuda para no volver a escribirlos.
 */
export default function SellerFields({ value, onChange, options, price, start = {}, publisher = false }: { value: SellerChoice; onChange: (v: SellerChoice) => void; options: SellerOptions; price: number; start?: SellerStart; publisher?: boolean }) {
  const uid = useId();
  const [name, setName] = useState(start.name ?? "");
  const [phone, setPhone] = useState(start.phone ?? "");
  const [document, setDocument] = useState(start.document ?? "");
  // null: el dueño no lo ha escrito; se llena solo con lo de siempre.
  const [typed, setPayout] = useState<string | null>(start.payout ? String(start.payout) : null);
  const [userId, setUserId] = useState(start.userId ? String(start.userId) : "");
  // Lo de siempre con un vendedor: el precio de la venta menos $50.000 de comisión y $20.000 de envío.
  const suggested = Math.max(0, price - 70_000);
  const payout = typed ?? (suggested > 0 ? String(suggested) : "");

  const payTo = value === "cuenta" ? options.accounts.find((a) => String(a.id) === userId)?.payTo : options.known.find((k) => k.name.toLowerCase() === name.trim().toLowerCase())?.payTo;
  // Dónde se le consigna: si ya lo tenemos se muestra; si no, se le pide con un enlace (queda en el pedido y puede ir por correo).
  const payBox = payTo ? (
    <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 sm:col-span-2">Se le consigna a <strong>{payTo}</strong>. Al guardar, en el pedido sale completo para copiarlo.</p>
  ) : (
    <div className="rounded-lg border border-line p-3 text-sm sm:col-span-2">
      {value === "vendedor" ? (
        <>
          <label className={labelCls} htmlFor={`${uid}-email`}>Correo del vendedor (opcional)</label>
          <input id={`${uid}-email`} name="ownerEmail" type="email" maxLength={120} autoComplete="off" className={inputCls} />
        </>
      ) : null}
      <label className={`flex items-start gap-2 ${value === "vendedor" ? "mt-2" : ""}`}>
        <input type="checkbox" name="askPay" defaultChecked className="mt-0.5 h-4 w-4 accent-accent" />
        <span>Pedirle por correo su Nequi o Bancolombia{value === "vendedor" ? " (si escribes el correo). Si no, en el pedido queda el enlace para mandárselo por WhatsApp." : "."}</span>
      </label>
    </div>
  );

  // Alguien que ya vendió antes: se completan su celular y su cédula.
  const typeName = (v: string) => {
    setName(v);
    const known = options.known.find((k) => k.name.toLowerCase() === v.trim().toLowerCase());
    if (!known) return;
    if (known.phone) setPhone(known.phone);
    if (known.document) setDocument(known.document);
  };

  const payoutField = (
    <div>
      <label className={labelCls} htmlFor={`${uid}-payout`}>¿Cuánto se le consigna?</label>
      <input id={`${uid}-payout`} name="ownerPayout" value={payout} onChange={(e) => setPayout(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="680000" className={inputCls} required />
      <p className="mt-1 text-[11px] text-muted">Sale solo: el precio menos $70.000 (tenis). Cámbialo si acordaron otro valor.</p>
      {suggested > 0 && suggested !== money(payout) ? (
        <button type="button" onClick={() => setPayout(String(suggested))} className="mt-1 text-[11px] font-semibold underline">Usar {formatPrice(suggested)} (el precio menos $70.000)</button>
      ) : null}
    </div>
  );

  return (
    <>
      <input type="hidden" name="seller" value={value} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onChange("vendedor")} aria-pressed={value === "vendedor"} className={tabCls(value === "vendedor")}>Alguien de la comunidad</button>
        {options.accounts.length > 0 ? <button type="button" onClick={() => onChange("cuenta")} aria-pressed={value === "cuenta"} className={tabCls(value === "cuenta")}>Un vendedor con cuenta</button> : null}
        <button type="button" onClick={() => onChange("casa")} aria-pressed={value === "casa"} className={tabCls(value === "casa")}>Es de la casa</button>
        {publisher ? <button type="button" onClick={() => onChange("revendedor")} aria-pressed={value === "revendedor"} className={tabCls(value === "revendedor")}>El que lo publicó en la página</button> : null}
      </div>
      <p className="mt-2 text-xs text-muted">
        {value === "casa"
          ? "El par es de Pitsneakers: no se le debe pago a nadie."
          : value === "vendedor"
            ? "Para una venta que cerró por WhatsApp. No necesita cuenta ni tener el par publicado."
            : value === "cuenta"
              ? "No importa si el par está publicado o no. Él ve la venta y su pago en su panel."
              : value === "revendedor"
                ? "Solo si la venta es del mismo par que está publicado: queda a nombre de quien lo tiene en su inventario."
                : "Elige una opción: con eso se sabe a quién pedirle el par y a quién consignarle."}
      </p>
      {value === "vendedor" ? (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor={`${uid}-name`}>Nombre del vendedor</label>
            <input id={`${uid}-name`} name="ownerName" value={name} onChange={(e) => typeName(e.target.value)} list={`${uid}-known`} maxLength={80} autoComplete="off" className={inputCls} required />
            <datalist id={`${uid}-known`}>{options.known.map((k) => <option key={k.name} value={k.name} />)}</datalist>
          </div>
          <div><label className={labelCls} htmlFor={`${uid}-phone`}>Celular del vendedor</label><input id={`${uid}-phone`} name="ownerPhone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="off" placeholder="3001234567" className={inputCls} /></div>
          <div><label className={labelCls} htmlFor={`${uid}-doc`}>Cédula del vendedor</label><input id={`${uid}-doc`} name="ownerDocument" value={document} onChange={(e) => setDocument(e.target.value)} inputMode="numeric" maxLength={14} autoComplete="off" className={inputCls} /></div>
          {payoutField}
          {payBox}
        </div>
      ) : value === "cuenta" ? (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor={`${uid}-user`}>Vendedor</label>
            <select id={`${uid}-user`} name="ownerUser" value={userId} onChange={(e) => setUserId(e.target.value)} required className={`${selectAutoCls} w-full`}>
              <option value="">Elige…</option>
              {options.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          {payoutField}
          {userId ? payBox : null}
        </div>
      ) : null}
    </>
  );
}
