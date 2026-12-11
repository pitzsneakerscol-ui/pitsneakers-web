import { PDFDocument, StandardFonts } from "pdf-lib";
import { getCurrentUser } from "@/lib/auth";
import { isDbConfigured } from "@/lib/db";
import { getOrderById, type CatalogOrder } from "@/lib/catalog-orders";
import { getGuide, isSkydropxConfigured } from "@/lib/skydropx";
import { todayBogota } from "@/lib/reseller-shared";

export const dynamic = "force-dynamic";
// Bajar y unir varias etiquetas puede tardar más que una página normal.
export const maxDuration = 60;

const MAX_LABELS = 40;

/** Descarga la etiqueta (PDF) de una guía. null si el enlace no responde con un PDF. */
async function fetchLabel(url: string): Promise<Uint8Array | null> {
  if (!/^https:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    // Todo PDF empieza por "%PDF".
    return bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 ? bytes : null;
  } catch {
    return null;
  }
}

/** La etiqueta de un pedido; si el enlace guardado ya venció, pide uno nuevo a Skydropx. */
async function labelOf(o: CatalogOrder): Promise<Uint8Array | null> {
  const saved = o.labelUrl ? await fetchLabel(o.labelUrl) : null;
  if (saved || !isSkydropxConfigured() || !o.skyShipmentId || o.skyShipmentId === "pending") return saved;
  const fresh = await getGuide(o.skyShipmentId).catch(() => null);
  return fresh?.labelUrl && fresh.labelUrl !== o.labelUrl ? fetchLabel(fresh.labelUrl) : null;
}

/**
 * Une en un solo PDF las etiquetas de los pedidos marcados en la lista (solo el dueño), en el mismo orden, para imprimirlas
 * de una vez. Si alguna no se pudo incluir, el PDF termina con una hoja que dice cuáles faltaron.
 */
export async function GET(req: Request) {
  if (!isDbConfigured()) return new Response("No disponible", { status: 404 });
  const user = await getCurrentUser();
  if (!user?.isAdmin) return new Response("Solo el administrador puede descargar las guías.", { status: 401 });

  const ids = [...new Set((new URL(req.url).searchParams.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX_LABELS);
  if (ids.length === 0) return new Response("Marca primero los pedidos cuyas guías quieres descargar.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const orders = (await Promise.all(ids.map((id) => getOrderById(id)))).filter((o): o is CatalogOrder => Boolean(o));
  const labels = await Promise.all(orders.map((o) => labelOf(o)));

  const out = await PDFDocument.create();
  const missing: string[] = [];
  for (const [i, o] of orders.entries()) {
    const bytes = labels[i];
    try {
      if (!bytes) throw new Error("sin etiqueta");
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      for (const page of await out.copyPages(doc, doc.getPageIndices())) out.addPage(page);
    } catch {
      missing.push(`${o.reference} - ${o.buyerName}`.slice(0, 80));
    }
  }

  if (missing.length === orders.length) {
    return new Response("Ninguno de los pedidos marcados tiene una guía de Skydropx para descargar. Genera primero la guía de cada uno.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (missing.length > 0) {
    const font = await out.embedFont(StandardFonts.Helvetica);
    // La fuente estándar solo trae letras latinas básicas: lo demás se cambia por "?" para que la hoja siempre se pueda escribir.
    const safe = (s: string) => s.replace(/[^\x20-\x7E\u00A1-\u00FF]/g, "?");
    const page = out.addPage([420, 595]);
    page.drawText("Guias que NO se pudieron incluir", { x: 30, y: 550, size: 14, font });
    page.drawText("Descargalas una por una desde la lista de pedidos.", { x: 30, y: 530, size: 9, font });
    missing.slice(0, 40).forEach((line, i) => page.drawText(safe(line), { x: 30, y: 505 - i * 12, size: 9, font }));
  }

  const pdf = await out.save();
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="guias-pitsneakers-${todayBogota()}-${orders.length - missing.length}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
