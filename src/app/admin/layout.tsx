import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isDbConfigured } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import "@/components/reseller/panel-light.css";
import AdminShell from "@/components/admin/AdminShell";
import { pendingQuestionCount } from "@/lib/market";
import { pendingReviewCount } from "@/lib/reviews";
import { todayBadgeCount } from "@/lib/today";
import { usedPendingCount } from "@/lib/used-pairs";
import { pendingVerificationCount } from "@/lib/catalog-orders";

// Todo el panel depende de la sesión y de la base de datos: nunca se prerenderiza.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Administración",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!isDbConfigured()) redirect("/revendedores");
  await requireAdmin();
  const [pending, reviewsPending, usedPending, todayCount, verifPending] = await Promise.all([pendingQuestionCount(), pendingReviewCount().catch(() => 0), usedPendingCount().catch(() => 0), todayBadgeCount(), pendingVerificationCount().catch(() => 0)]);
  return <AdminShell pending={pending} reviewsPending={reviewsPending} usedPending={usedPending} todayCount={todayCount} verifPending={verifPending}>{children}</AdminShell>;
}
