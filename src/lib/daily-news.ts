import "server-only";
import { dailyNews, newsSkips, type NewsSlot } from "@/config/daily-news";
import { MAX_PER_SEND, pendingCount, sendCampaign } from "@/lib/campaigns";
import { buildNewsEmail, newsPlan, type NewsEmail, type NewsPlan } from "@/lib/daily-news-content";
import { getDb } from "@/lib/db";
import { isEmailConfigured } from "@/lib/email";
import { getAllGroups } from "@/lib/products";

const HOUR = 3_600_000;
/** Los registros de envío de los correos diarios viejos se borran: solo sirven para no repetir el mismo correo. */
const KEEP_DAYS = 10;

export interface NewsRun {
  /** Por qué no se hizo nada ("" si sí se intentó). */
  skipped: string;
  campaign: string;
  subject: string;
  /** Pares nuevos que lleva el correo. */
  fresh: number;
  /** Correos enviados o programados en esta pasada. */
  sent: number;
  failed: number;
  invalid: number;
  /** Contactos que faltan (si la pasada se quedó sin tiempo o Resend falló). */
  left: number;
  /** Hora a la que quedaron programados (0 = salieron de inmediato). */
  scheduledAt: number;
  error: string;
}

const none = (skipped: string, plan?: NewsPlan): NewsRun => ({ skipped, campaign: plan?.campaign ?? "", subject: "", fresh: 0, sent: 0, failed: 0, invalid: 0, left: 0, scheduledAt: 0, error: "" });

/** El correo que saldría en un turno con el catálogo de este momento (para la vista previa del admin y para el envío). */
export async function previewNews(slot: NewsSlot, now = Date.now()): Promise<{ plan: NewsPlan; mail: NewsEmail | null }> {
  const plan = newsPlan(slot, now);
  return { plan, mail: buildNewsEmail(await getAllGroups(), plan) };
}

/**
 * Envía (o deja programado en Resend para la hora en punto) el correo de novedades de un turno a todos los contactos activos.
 * Cada contacto queda anotado con la campaña del turno: una segunda pasada solo completa a los que faltaron.
 */
export async function runDailyNews(slot: NewsSlot, opts: { now?: number; budgetMs?: number } = {}): Promise<NewsRun> {
  const now = opts.now ?? Date.now();
  const deadline = Date.now() + (opts.budgetMs ?? 200_000);
  const plan = newsPlan(slot, now);
  if (!dailyNews.enabled || process.env.NOVEDADES_AUTO === "0") return none("El correo diario de novedades está apagado.", plan);
  if (newsSkips[plan.dateKey]?.includes(slot)) return none("Este correo se apagó solo por hoy (ver newsSkips).", plan);
  if (!isEmailConfigured()) return none("El envío de correos no está configurado.", plan);
  if (now > plan.sendAt + dailyNews.maxLateHours * HOUR) return none("La hora de este correo ya pasó hace rato: no se envía tarde.", plan);
  if (now < plan.windowEnd - 10 * 60_000) return none("Todavía no es hora de armar este correo.", plan);

  const mail = buildNewsEmail(await getAllGroups(), plan);
  if (!mail) return none("El catálogo no tiene suficientes pares con foto para armar el correo.", plan);

  const db = await getDb();
  // Limpieza: los registros de los correos diarios de hace más de unos días ya no sirven.
  await db.execute({ sql: "DELETE FROM marketing_sends WHERE campaign LIKE 'novedades-%' AND sent_at < ?", args: [now - KEEP_DAYS * 24 * HOUR] }).catch(() => undefined);

  // Si falta más de un minuto para la hora, Resend los guarda y los entrega en punto; si ya es la hora, salen de una vez.
  const scheduledAt = plan.sendAt > now + 60_000 ? plan.sendAt : 0;
  const out: NewsRun = { skipped: "", campaign: mail.campaign, subject: mail.subject, fresh: mail.fresh, sent: 0, failed: 0, invalid: 0, left: 0, scheduledAt, error: "" };

  while (Date.now() < deadline) {
    if ((await pendingCount(mail.campaign)) === 0) break;
    const r = await sendCampaign(mail.campaign, mail.subject, mail.body, MAX_PER_SEND, scheduledAt ? { scheduledAt } : {});
    out.sent += r.sent;
    out.failed += r.failed;
    out.invalid += r.invalid;
    if (r.firstError) out.error ||= r.firstError;
    // Sin avances (Resend caído, cupo agotado): se deja para la siguiente pasada en vez de insistir.
    if (r.sent === 0) break;
  }
  out.left = await pendingCount(mail.campaign);
  return out;
}
