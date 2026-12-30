import "server-only";
import { siteConfig } from "@/config/site";
import { getDb } from "@/lib/db";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { formatPrice } from "@/lib/format";
import { createNotification } from "@/lib/notifications";
import { confirmPath, getStockCheckSetting, listStockCheckSellers, pairsToConfirm, type StockCheckPair } from "@/lib/stock-check";
import { mondayOf, weekdayOf, weekKey } from "@/lib/stock-check-shared";

const SHOW = 12;

/** El correo que le llega al vendedor: el del lunes y, si no ha respondido, el recordatorio del miércoles. */
export function stockCheckEmail(o: { name: string; pairs: StockCheckPair[]; url: string; reminder: boolean; enforced: boolean }): { subject: string; body: string } {
  const n = o.pairs.length;
  const many = n !== 1;
  // Mismo par y mismo precio en varias tallas = una sola línea.
  const lines = new Map<string, { name: string; price: number; sizes: string[] }>();
  for (const p of o.pairs) {
    const g = lines.get(`${p.name}|${p.price}`) ?? { name: p.name, price: p.price, sizes: [] };
    if (p.size && !g.sizes.includes(p.size)) g.sizes.push(p.size);
    lines.set(`${p.name}|${p.price}`, g);
  }
  const list = [...lines.values()];
  const subject = o.reminder
    ? `Falta tu confirmación: ¿${many ? `siguen disponibles tus ${n} pares` : "sigue disponible tu par"}?`
    : `¿${many ? `Siguen disponibles tus ${n} pares` : "Sigue disponible tu par"}?`;
  const body = [
    `# ¿Todavía ${many ? "tienes ==estos pares?==" : "tienes ==este par?=="}`,
    "",
    `Hola ${o.name},`,
    "",
    o.reminder
      ? "Todavía no nos has confirmado tu inventario de esta semana. Es un toque y no necesitas contraseña."
      : "Cada semana confirmamos el inventario para no vender un par que ya no está. Es un toque y no necesitas contraseña.",
    "",
    `[boton: Confirmar mi inventario | ${o.url}]`,
    "",
    ...list.slice(0, SHOW).map((g) => `- **${g.name}**${g.sizes.length ? ` · ${g.sizes.length > 1 ? "tallas" : "talla"} ${g.sizes.join(", ")}` : ""}${g.price > 0 ? ` · ${formatPrice(g.price)}` : ""}`),
    ...(list.length > SHOW ? [`- …y ${list.length - SHOW} modelos más, los ves todos al abrir el enlace`] : []),
    "",
    "Si ya vendiste alguno por fuera, márcalo ahí mismo y sale de la página al instante.",
    "",
    o.enforced
      ? "> **Hazlo antes del viernes.** Los pares sin confirmar dejan de venderse en línea hasta que nos respondas."
      : "> **Hazlo antes del viernes.** Muy pronto los pares sin confirmar dejarán de venderse en línea hasta que el vendedor responda.",
    "",
    "Y cuando vendas un par por tu cuenta, márcalo ese mismo día: así ningún cliente paga por algo que ya no tienes.",
  ].join("\n");
  return { subject, body };
}

/** Mensaje de WhatsApp que el dueño le manda a un vendedor que no ha respondido. */
export const stockCheckWhatsApp = (name: string, pairs: number, url: string) =>
  `Hola ${name}, te escribo de Pitsneakers. ¿Me confirmas si ${pairs === 1 ? "tu par sigue disponible" : `tus ${pairs} pares siguen disponibles`}? Es un toque, sin contraseña: ${url}`;

export const confirmUrl = (token: string) => `${siteConfig.siteUrl.replace(/\/$/, "")}${confirmPath(token)}`;

export interface StockCheckRun {
  tipo: "lunes" | "recordatorio" | "ninguno";
  vendedores: number;
  correos: number;
  fallidos: number;
}

/** Lunes: pregunta a todos los que tienen pares. Miércoles: recuerda a los que no han respondido. Se puede repetir sin mandar doble. */
export async function runStockCheck(now: number, budgetMs: number): Promise<StockCheckRun> {
  const day = weekdayOf(now);
  const run: StockCheckRun = { tipo: day === 1 ? "lunes" : day === 3 ? "recordatorio" : "ninguno", vendedores: 0, correos: 0, fallidos: 0 };
  const { mode, since } = await getStockCheckSetting();
  if (run.tipo === "ninguno" || mode === "off") return { ...run, tipo: "ninguno" };
  const late = run.tipo === "recordatorio";
  // Encendida a mitad de semana: la primera pregunta sale el lunes siguiente, no un recordatorio de algo que nadie recibió.
  if (late && since >= mondayOf(now)) return { ...run, tipo: "ninguno" };
  const column = late ? "reminded_week" : "asked_week";
  const week = weekKey(now);
  const db = await getDb();
  const deadline = Date.now() + budgetMs;
  for (const s of await listStockCheckSellers()) {
    if (s.confirmedAt >= mondayOf(now) || (late ? s.remindedWeek : s.askedWeek) === week) continue;
    // Si el lunes no le llegó la pregunta (falló la tarea), el miércoles la recibe como primera vez.
    const reminder = late && s.askedWeek === week;
    if (Date.now() > deadline) break;
    // Se aparta antes de mandar: si la tarea corre dos veces, nadie recibe dos correos.
    const claim = await db.execute({ sql: `UPDATE stock_checks SET ${column} = ? WHERE user_id = ? AND ${column} != ?`, args: [week, s.userId, week] });
    if (claim.rowsAffected === 0) continue;
    run.vendedores++;
    const pairs = await pairsToConfirm(s.userId);
    await createNotification(s.userId, {
      kind: "inventario",
      title: reminder ? "Falta confirmar tu inventario" : "Confirma tu inventario de esta semana",
      body: `¿${pairs.length === 1 ? "Sigue disponible tu par" : `Siguen disponibles tus ${pairs.length} pares`}? Es un toque.`,
      href: confirmPath(s.token),
    });
    if (!s.email || !isEmailConfigured()) continue;
    const mail = stockCheckEmail({ name: s.name, pairs, url: confirmUrl(s.token), reminder, enforced: mode === "activa" });
    const r = await sendEmail({ to: s.email, subject: mail.subject, body: mail.body });
    if (r.ok) run.correos++;
    else {
      run.fallidos++;
      console.error("[disponibilidad] no salió un correo:", r.error);
    }
    // El servicio de correo acepta pocos envíos por segundo.
    await new Promise((ok) => setTimeout(ok, 600));
  }
  return run;
}
