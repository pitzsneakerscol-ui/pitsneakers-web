import type { Metadata } from "next";
import { serverNow } from "@/lib/auction";
import { ago, waLink, waNumber } from "@/lib/admin-shared";
import { renderEmailHtml } from "@/lib/email-templates";
import { getStockCheckSetting, listStockCheckSellers, pairsToConfirm, type StockCheckSeller } from "@/lib/stock-check";
import { confirmUrl, stockCheckEmail, stockCheckWhatsApp } from "@/lib/stock-check-send";
import { mondayOf, pairState, type StockCheckMode } from "@/lib/stock-check-shared";
import { btnAccent, btnGhost, btnPrimary, cardCls } from "@/components/reseller/ui";
import { confirmFor, enforce, onlyAsk, turnOff } from "./actions";

export const metadata: Metadata = { title: "Confirmar inventario" };
export const dynamic = "force-dynamic";

const MODES: Record<StockCheckMode, { title: string; text: string }> = {
  off: { title: "Apagada", text: "No se le escribe a nadie y la página vende igual que siempre." },
  aviso: { title: "Solo preguntar", text: "Los vendedores reciben el correo el lunes y un recordatorio el miércoles. A nadie se le quita el botón de comprar." },
  activa: { title: "Activa", text: "Además, desde el viernes los pares sin confirmar muestran «Consultar disponibilidad» en vez de «Comprar». A las 3 semanas se esconden hasta que el vendedor responda." },
};
const DONE: Record<StockCheckMode, string> = {
  off: "Listo: la confirmación quedó apagada.",
  aviso: "Listo: el próximo lunes sale el primer correo. Por ahora la página no cambia.",
  activa: "Listo: lo que no se confirme antes del viernes pasa a «Consultar disponibilidad».",
};

const sellersText = (n: number) => `${n} vendedor${n === 1 ? "" : "es"}`;
const pairsText = (n: number) => `${n} par${n === 1 ? "" : "es"}`;

function Row({ s, done, state }: { s: StockCheckSeller; done: boolean; state: string }) {
  const phone = waNumber(s.whatsapp);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:p-4">
      <div className="min-w-0 flex-1 basis-52">
        <p className="text-sm font-semibold">{s.name} <span className="font-normal text-muted">· {pairsText(s.pairs)}</span></p>
        <p className="text-xs text-muted">
          {s.confirmedAt ? `Confirmó ${ago(s.confirmedAt)}${s.confirmedBy === "admin" ? " (lo hiciste tú)" : ""}` : "Nunca ha confirmado"}
          {s.gone > 0 ? ` · ${pairsText(s.gone)} que ya no tiene` : ""}
          {!s.email ? " · sin correo" : ""}
          {state}
        </p>
      </div>
      {done ? null : (
        <div className="flex flex-wrap gap-2">
          {phone ? <a href={waLink(phone, stockCheckWhatsApp(s.name, s.pairs, confirmUrl(s.token)))} target="_blank" rel="noreferrer" className={btnGhost}>WhatsApp</a> : null}
          <form action={confirmFor}>
            <input type="hidden" name="id" value={s.userId} />
            <button type="submit" className={btnGhost}>Marcar disponibles</button>
          </form>
        </div>
      )}
    </li>
  );
}

export default async function DisponibilidadPage({ searchParams }: { searchParams: Promise<{ m?: string; c?: string }> }) {
  const { m, c } = await searchParams;
  const now = serverNow();
  const [{ mode, since }, sellers] = await Promise.all([getStockCheckSetting(), listStockCheckSellers()]);
  const week = mondayOf(now);
  const done = sellers.filter((s) => s.confirmedAt >= week);
  const waiting = sellers.filter((s) => s.confirmedAt < week);
  const count = (list: StockCheckSeller[]) => list.reduce((n, s) => n + s.pairs, 0);
  const late = mode === "off" ? [] : sellers.filter((s) => pairState(Math.max(since, s.confirmedAt), now) !== "ok");
  const helped = c ? sellers.find((s) => s.userId === Number(c)) : undefined;
  const notice = helped ? `Listo: ${pairsText(helped.pairs)} de ${helped.name} ${helped.pairs === 1 ? "quedó confirmado" : "quedaron confirmados"} por esta semana.` : m && m in DONE ? DONE[m as StockCheckMode] : "";
  const sample = sellers.find((s) => s.pairs >= 3 && s.pairs <= 12) ?? sellers[0];
  const mail = sample ? stockCheckEmail({ name: sample.name, pairs: await pairsToConfirm(sample.userId), url: confirmUrl("ejemplo"), reminder: false, enforced: mode === "activa" }) : null;
  const stateOf = (s: StockCheckSeller) => {
    if (mode !== "activa") return "";
    const st = pairState(Math.max(since, s.confirmedAt), now);
    return st === "ok" ? "" : st === "consult" ? " · en la página salen para consultar" : " · escondidos de la página";
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-4xl tracking-wide sm:text-5xl">Confirmar inventario</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">Cada semana los vendedores dicen si sus pares siguen disponibles, para no vender algo que ya no está y tener que devolver el dinero.</p>
      </header>

      {notice ? <p role="status" className="rounded-xl border border-line bg-paper px-4 py-3 text-sm font-semibold">{notice}</p> : null}

      <section className={`${cardCls} space-y-3 p-4 sm:p-5`}>
        <h2 className="text-base font-semibold">{MODES[mode].title}</h2>
        <p className="max-w-2xl text-sm text-muted">{MODES[mode].text}</p>
        {mode === "aviso" && late.length > 0 ? <p className="text-sm">Si la activas hoy, {pairsText(count(late))} de {sellersText(late.length)} pasa{count(late) === 1 ? "" : "n"} a «Consultar disponibilidad».</p> : null}
        <div className="flex flex-wrap gap-2">
          {mode === "off" ? <form action={onlyAsk}><button type="submit" className={btnPrimary}>Empezar a preguntar</button></form> : null}
          {mode === "aviso" ? <form action={enforce}><button type="submit" className={btnAccent}>Activar en la página</button></form> : null}
          {mode === "activa" ? <form action={onlyAsk}><button type="submit" className={btnGhost}>Volver a solo preguntar</button></form> : null}
          {mode !== "off" ? <form action={turnOff}><button type="submit" className={btnGhost}>Apagar</button></form> : null}
        </div>
      </section>

      <section>
        <h2 className="text-base font-semibold">Sin confirmar esta semana <span className="font-normal text-muted">· {sellersText(waiting.length)}, {pairsText(count(waiting))}</span></h2>
        {waiting.length ? <ul className={`${cardCls} mt-3 divide-y divide-line`}>{waiting.map((s) => <Row key={s.userId} s={s} done={false} state={stateOf(s)} />)}</ul> : <p className="mt-2 text-sm text-muted">Todos confirmaron.</p>}
      </section>

      {done.length ? (
        <details>
          <summary className="cursor-pointer text-base font-semibold">Ya confirmaron <span className="font-normal text-muted">· {sellersText(done.length)}, {pairsText(count(done))}</span></summary>
          <ul className={`${cardCls} mt-3 divide-y divide-line`}>{done.map((s) => <Row key={s.userId} s={s} done state="" />)}</ul>
        </details>
      ) : null}

      {mail ? (
        <details>
          <summary className="cursor-pointer text-base font-semibold">Ver el correo que reciben</summary>
          <p className="mb-3 mt-2 text-sm text-muted">Asunto: {mail.subject}</p>
          <iframe title="Vista previa del correo" sandbox="" srcDoc={renderEmailHtml(mail.subject, mail.body)} className="h-[56rem] w-full rounded-xl border border-line bg-white" />
        </details>
      ) : null}
    </div>
  );
}
