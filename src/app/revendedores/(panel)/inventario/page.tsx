import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { ensureSynced } from "@/lib/seller-sync";
import { listItems } from "@/lib/reseller";
import { getPayoutInfo } from "@/lib/seller-payout";
import { getItemVerifications } from "@/lib/item-verification";
import { serverNow } from "@/lib/auction";
import { pendingConfirmation } from "@/lib/stock-check";
import { todayBogota } from "@/lib/reseller-shared";
import { getCatalogEntries } from "@/lib/reseller-catalog";
import AddItemsPanel from "@/components/reseller/AddItemsPanel";
import InventoryTable from "@/components/reseller/InventoryTable";
import ImportForm from "@/components/reseller/ImportForm";

export const metadata: Metadata = { title: "Mi inventario" };

export default async function InventarioPage() {
  const user = await requireUser();
  if (!user.isAdmin) await ensureSynced(user.id, user.username);
  const [toConfirm, items, catalog, payout, verifs] = await Promise.all([user.isAdmin ? null : pendingConfirmation(user.id, serverNow()), listItems(user.id), getCatalogEntries(), getPayoutInfo(user.id), getItemVerifications(user.id)]);
  const open = items.filter((i) => i.status !== "vendido");
  const today = todayBogota();

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl tracking-wide sm:text-5xl">Inventario</h1>
          <p className="mt-2 text-sm text-muted">
            Los pares que tienes ahora: lo que pagaste, la talla y cuánto esperas cobrar.
          </p>
        </div>
        {!user.isAdmin && (
          <Link href="/revendedores/black-friday" className="inline-flex items-center justify-center rounded-full bg-accent px-5 py-3 text-xs font-semibold uppercase tracking-wide text-white transition hover:brightness-110">
            Ofrecer pares en Black Friday
          </Link>
        )}
      </header>
      {toConfirm ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink bg-paper-raised p-4">
          <p className="min-w-0 flex-1 basis-56 text-sm"><strong>¿Tus pares siguen disponibles?</strong> Confírmalos esta semana para que se sigan vendiendo en la página.</p>
          <Link href={toConfirm} className="inline-flex items-center justify-center rounded-full bg-ink px-5 py-3 text-xs font-semibold uppercase tracking-wide text-white">Confirmar</Link>
        </div>
      ) : null}
      <AddItemsPanel catalog={catalog} today={today} startOpen={open.length === 0} usedReview={!user.isAdmin} />
      <InventoryTable
        items={open}
        catalog={catalog}
        today={today}
        ownerName={user.displayName || user.username}
        payout={payout}
        verifs={Object.fromEntries(verifs)}
      />
      <ImportForm />
    </div>
  );
}
