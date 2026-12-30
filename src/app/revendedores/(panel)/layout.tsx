import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isDbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import "@/components/reseller/panel-light.css";
import ResellerShell from "@/components/reseller/ResellerShell";
import { PANEL_THEME_COOKIE } from "@/lib/panel-theme";
import { unreadCount } from "@/lib/notifications";
import { pendingOfferCount } from "@/lib/offers";
import { ensureSynced } from "@/lib/seller-sync";
import { webPushPublicKey } from "@/lib/web-push";
import WebPushToggle from "@/components/reseller/WebPushToggle";

export const metadata: Metadata = {
  title: "Mi panel de revendedor",
  robots: { index: false, follow: false },
};

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isDbConfigured()) redirect("/revendedores");
  const user = await requireUser();
  // Pares del catálogo asignados a este usuario (columna VENDEDOR): se cargan solos al entrar.
  if (!user.isAdmin) await ensureSynced(user.id, user.username);
  const [unread, offers] = user.isAdmin ? [0, 0] : await Promise.all([unreadCount(user.id), pendingOfferCount(user.id)]);
  // Blanco por defecto; el vendedor lo puede pasar a negro con el botón de arriba.
  const dark = (await cookies()).get(PANEL_THEME_COOKIE)?.value === "negro";
  const pushKey = webPushPublicKey();
  return (
    <ResellerShell name={user.displayName || user.username} isAdmin={user.isAdmin} unread={unread} offers={offers} startDark={dark}>
      {!user.isAdmin && pushKey ? <WebPushToggle publicKey={pushKey} banner /> : null}
      {children}
    </ResellerShell>
  );
}
