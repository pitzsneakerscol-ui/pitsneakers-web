import { siteConfig } from "@/config/site";
import { formatPrice } from "@/lib/format";
import { formatWhen } from "@/lib/auction-shared";

const url = () => `${siteConfig.siteUrl.replace(/\/$/, "")}/trivia`;

/** Correo al ganador con su código de crédito. */
export function creditWinnerEmail(o: { code: string; amount: number; title: string; perfect?: boolean }): { subject: string; body: string } {
  return {
    subject: `Ganaste ${formatPrice(o.amount)} de crédito en Pitsneakers 🏆`,
    body: [
      o.perfect ? "# ¡Acertaste ==todas==!" : "# ¡Ganaste ==la trivia==!",
      "",
      o.perfect
        ? `No fallaste ni una en **${o.title}** y te llevas el bono de **${formatPrice(o.amount)}** para tu próxima compra.`
        : `Ganaste **${o.title}** y te llevas **${formatPrice(o.amount)}** para tu próxima compra.`,
      "",
      `> **Tu código:** ==${o.code}==`,
      `> Valor: ${formatPrice(o.amount)} de descuento. Es personal: úsalo con este mismo correo.`,
      "",
      "- Entra a cualquier par del catálogo y pulsa **Comprar ahora**.",
      "- Escribe tu código en el campo de crédito y se descuenta del total.",
      "",
      `[boton: Ir al catálogo | ${siteConfig.siteUrl.replace(/\/$/, "")}/sneakers]`,
      "",
      "**Equipo Pitsneakers**",
    ].join("\n"),
  };
}

/** Aviso a la lista de espera: hay trivia con premio. */
export function triviaAnnounceEmail(o: { title: string; startsAt: number; prize: number; questions: number }): { subject: string; body: string } {
  return {
    subject: `Trivia en vivo: gana ${formatPrice(o.prize)} 🎮`,
    body: [
      `# ${o.title}`,
      "",
      `Juega la trivia en vivo de Pitsneakers: **${o.questions} preguntas**, contra el reloj. Quien responda mejor se lleva **${formatPrice(o.prize)}** de crédito para comprar.`,
      "",
      `> **Empieza:** ${formatWhen(o.startsAt)} (hora de Colombia)`,
      "",
      "- Entra unos minutos antes: no necesitas código ni registro.",
      "- Cada pregunta tiene pocos segundos: responde rápido, el tiempo cuenta para el desempate.",
      "",
      `[boton: Entrar a la trivia | ${url()}]`,
      "",
      "**Equipo Pitsneakers**",
    ].join("\n"),
  };
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" });

export interface ReminderInfo {
  title: string;
  /** hora en que abre la sala (la que se anuncia) */
  doorsAt: number;
  /** hora de la primera pregunta */
  startsAt: number;
  prize: number;
  perfectPrize: number;
  /** cuántos se llevan el bono por acertar todas (0 = todos los que lo logren) */
  perfectCap: number;
  questions: number;
  seconds: number;
  minCorrect: number;
  maxWinners: number;
  /** pase personal de quien recibe el correo (la trivia ya no lo pide; sigue sirviendo para la subasta) */
  pass: string;
}

const prizeLines = (o: ReminderInfo): string[] => {
  const need = o.minCorrect > 0 ? Math.min(o.minCorrect, o.questions) : o.questions;
  const cap = o.maxWinners === 1 ? " Solo hay un ganador: el mejor puntaje; si hay empate, gana quien respondió más rápido." : o.maxWinners > 0 ? ` Ganan los ${o.maxWinners} mejores puntajes; si hay empate, gana quien respondió más rápido.` : "";
  if (o.perfectPrize > o.prize && need < o.questions) {
    return [
      o.perfectCap === 1
        ? `> **El más rápido en acertar las ${o.questions}:** bono de ${formatPrice(o.perfectPrize)} para comprar en Pitsneakers.`
        : `> **Si aciertas las ${o.questions}:** bono de ${formatPrice(o.perfectPrize)} para comprar en Pitsneakers.`,
      `> **Con ${need} o más aciertos:** ${formatPrice(o.prize)} de crédito.${cap}`,
    ];
  }
  return [`> **Premio:** ${formatPrice(Math.max(o.prize, o.perfectPrize))} de crédito con ${need === o.questions ? "todas las respuestas buenas" : `${need} o más aciertos`}.${cap}`];
};

const howToEnter = (o: ReminderInfo): string[] => [
  "- Entra directo desde el botón: ya no necesitas pase ni código. Solo escribes tu nombre antes de empezar.",
  `- La sala abre a las ${clock(o.doorsAt)} y la primera pregunta sale a las ${clock(o.startsAt)} en punto. Quien llega tarde pierde preguntas.`,
];

const top = (o: ReminderInfo) => formatPrice(Math.max(o.prize, o.perfectPrize));

/** Primer aviso de la trivia semanal: sale media hora antes de abrir la sala. */
export function triviaSoonEmail(o: ReminderInfo, minutesBefore: number): { subject: string; body: string } {
  return {
    subject: `Hoy ${clock(o.doorsAt)}: trivia Pitsneakers, gana hasta ${top(o)} 🧠`,
    body: [
      `# La trivia empieza ==en ${minutesBefore} minutos==`,
      "",
      `Hoy a las **${clock(o.doorsAt)}** jugamos la trivia en vivo de Pitsneakers: **${o.questions} preguntas** de cultura sneaker y de Pitsneakers, con ${o.seconds} segundos para cada una.`,
      "",
      ...prizeLines(o),
      "",
      ...howToEnter(o),
      "",
      `[boton: Entrar a la trivia | ${url()}]`,
      "",
      "**Equipo Pitsneakers**",
    ].join("\n"),
  };
}

/** Segundo aviso: sale a la hora en que abre la sala, unos minutos antes de la primera pregunta. */
export function triviaLiveEmail(o: ReminderInfo): { subject: string; body: string } {
  const wait = Math.max(1, Math.round((o.startsAt - o.doorsAt) / 60_000));
  return {
    subject: `Ya abrió la trivia: primera pregunta a las ${clock(o.startsAt)} ⏱️`,
    body: [
      `# Entra ya: ==empezamos en ${wait} minutos==`,
      "",
      `La sala de **${o.title}** ya está abierta. Son ${o.questions} preguntas de cultura sneaker y de Pitsneakers, y puedes ganar hasta **${top(o)}** de crédito para comprar en Pitsneakers.`,
      "",
      ...prizeLines(o),
      "",
      ...howToEnter(o),
      "",
      `[boton: Entrar a la trivia | ${url()}]`,
      "",
      "**Equipo Pitsneakers**",
    ].join("\n"),
  };
}
