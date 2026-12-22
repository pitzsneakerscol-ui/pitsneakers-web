import { NextResponse, after } from "next/server";
import { syncTrackingSoon } from "@/lib/tracking-sync";
import { getAllGroups } from "@/lib/products";
import { toCardGroup } from "@/lib/grouping";

// "Vistos hace poco": el navegador recuerda qué pares abrió la persona y aquí se le devuelven los que siguen publicados,
// con su precio y su foto de hoy (un par que ya se vendió simplemente no vuelve).
export async function GET(req: Request) {
  const wanted = (new URL(req.url).searchParams.get("s") ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => /^[a-z0-9-]{1,120}$/.test(x))
    .slice(0, 12);
  // De pasada: pone al día el rastreo de los envíos (como mucho cada 10 minutos; no demora la respuesta).
  after(() => syncTrackingSoon());
  if (wanted.length === 0) return NextResponse.json([]);
  const bySlug = new Map((await getAllGroups()).map((g) => [g.groupSlug, g]));
  const cards = wanted.flatMap((slug) => {
    const g = bySlug.get(slug);
    return g ? [toCardGroup(g)] : [];
  });
  return NextResponse.json(cards, { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600" } });
}
