import CopyValue from "@/components/admin/CopyValue";
import CopyLink from "@/components/admin/CopyLink";
import SubmitOnce from "@/components/admin/SubmitOnce";
import { btnGhost, inputCls } from "@/components/reseller/ui";
import { askPayData } from "@/app/admin/pedidos/pay-actions";
import { ensurePayLink, payAmount, payLinkUrl, payTarget } from "@/lib/pay-link";
import { isWallet } from "@/lib/payout-shared";
import { formatPrice } from "@/lib/format";
import type { CatalogOrder } from "@/lib/catalog-orders";

/** En el pedido: los datos para consignarle a quien lo vendió (listos para copiar) o el enlace para pedírselos. */
export default async function SellerPayment({ order: o }: { order: CatalogOrder }) {
  const link = await ensurePayLink(o);
  if (!link) return null;
  const info = await payTarget(o, link);
  if (info) {
    const bank = isWallet(info.method) ? info.method : `${info.method === "Otro banco" ? info.bank : info.method} · ${info.accountType}`;
    return (
      <div className="mt-2 rounded-lg bg-paper p-3 text-sm">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Consignar por {bank}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <CopyValue label={isWallet(info.method) ? `Número ${info.method}` : "Número de cuenta"} value={info.accountNumber} />
          <CopyValue label="Valor" value={String(payAmount(o))} show={formatPrice(payAmount(o))} />
          <CopyValue label="Titular" value={info.holder} />
          <CopyValue label="Cédula o NIT" value={info.document} />
        </div>
      </div>
    );
  }
  const url = payLinkUrl(link.token);
  const phone = o.ownerPhone.replace(/\D/g, "");
  const text = `Hola ${o.ownerName.split(" ")[0]} 👋 Para consignarte ${formatPrice(payAmount(o))} por tu ${`${o.brand} ${o.productName}`.replace(/^(\S+) \1 /i, "$1 ")}, deja aquí tu Nequi o Bancolombia: ${url}`;
  return (
    <div className="mt-2 rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
      <p className="font-semibold">Todavía no tenemos dónde consignarle. Mándale este enlace:</p>
      <CopyLink value={url} />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {/^3\d{9}$/.test(phone) && !o.sellerId ? <a className={btnGhost} target="_blank" rel="noreferrer" href={`https://wa.me/57${phone}?text=${encodeURIComponent(text)}`}>Enviar por WhatsApp</a> : null}
        <form action={askPayData} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={o.id} />
          {o.sellerId ? null : <input name="ownerEmail" type="email" required defaultValue={link.email} placeholder="correo del vendedor" aria-label="Correo del vendedor" className={`${inputCls} !w-56`} />}
          <SubmitOnce busy="Enviando…" className={btnGhost}>Enviar por correo</SubmitOnce>
        </form>
      </div>
    </div>
  );
}
