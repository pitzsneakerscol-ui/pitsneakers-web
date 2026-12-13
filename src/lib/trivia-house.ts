import "server-only";
import { siteConfig } from "@/config/site";
import { weeklyTrivia as W } from "@/config/trivia";
import { formatPrice } from "@/lib/format";
import { getAllGroups } from "@/lib/products";
import type { BankQuestion } from "@/data/trivia-bank";

const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** Tres opciones distintas de la correcta, tomadas en orden de una lista de candidatas. */
const others = (ok: string, pool: string[]): [string, string, string] => {
  const o = pool.filter((x) => x !== ok).slice(0, 3);
  return [o[0], o[1], o[2]];
};

/**
 * Preguntas sobre Pitsneakers. Salen de los datos reales de la página (config y catálogo) en el momento en que se crea el
 * juego, así la respuesta siempre es la de hoy. Si cambias un dato en src/config, la pregunta cambia sola.
 */
export async function houseQuestions(): Promise<BankQuestion[]> {
  const city = siteConfig.city.split(",")[0].trim();
  const day = DAYS[W.weekday];
  const qs: BankQuestion[] = [
    ["¿En qué ciudad está Pitsneakers?", city, others(city, ["Bogotá", "Medellín", "Cali", "Barranquilla"])],
    ["¿Cuál es el Instagram de Pitsneakers?", siteConfig.instagramHandle, ["@pitsneakers.oficial", "@pit_sneakers_co", "@pitsneakersbogota"]],
    ["¿Qué hace Pitsneakers con cada par antes de publicarlo?", "Lo revisa y verifica que sea original", ["Lo pinta de otro color", "Le cambia la caja", "Nada, se publica como llega"]],
    ["¿Qué día de la semana es la trivia de Pitsneakers?", day, others(day, ["Domingo", "Jueves", "Martes", "Viernes"])],
    ["¿A dónde hace envíos Pitsneakers?", "A todo el país", ["Solo a Bogotá", "Solo a ciudades capitales", "No hace envíos"]],
    ["Si el precio de un par no te convence, ¿qué puedes hacer en la página de Pitsneakers?", "Hacer una oferta", ["Pedir fiado", "Alquilarlo por un día", "Nada, el precio es fijo"]],
    ["Además de comprar, ¿qué más puedes hacer con tus pares en Pitsneakers?", "Venderlos o intercambiarlos", ["Mandarlos a lavar", "Alquilarlos", "Mandarlos a pintar"]],
    ["Si no encuentras tu par en Pitsneakers, ¿cómo lo puedes pedir?", "Por encargo VIP", ["No se puede", "Solo viajando a la tienda", "Esperando un año"]],
    ["¿Qué día de la semana llegan los nuevos ingresos a la comunidad de Pitsneakers?", "Lunes", ["Miércoles", "Viernes", "Domingo"]],
  ];
  if (W.perfectPrize > W.prize) {
    const ok = formatPrice(W.perfectPrize);
    qs.push([W.perfectWinners === 1 ? "¿Cuánto crédito gana el más rápido en acertar todas las preguntas de esta trivia?" : "¿Cuánto crédito gana quien acierta todas las preguntas de esta trivia?", ok, others(ok, [formatPrice(W.prize), formatPrice(W.perfectPrize * 2), formatPrice(Math.round(W.prize / 2))])]);
  }
  const groups = siteConfig.stats.whatsappGroups;
  if (Number.isInteger(groups) && groups > 1) {
    qs.push(["¿Cuántos grupos de WhatsApp tiene la comunidad de Pitsneakers?", String(groups), others(String(groups), [String(groups - 4 > 0 ? groups - 4 : groups + 9), String(groups + 6), String(groups + 14)])]);
  }
  // Cuántas referencias hay publicadas: se pregunta por rangos anchos, y solo si el número no está pegado a un borde
  // (el juego se crea varios días antes y el catálogo se mueve).
  try {
    const n = (await getAllGroups()).length;
    const bounds = [100, 300, 1000];
    const labels = ["Menos de 100", "Entre 100 y 300", "Entre 300 y 1.000", "Más de 1.000"];
    const far = bounds.every((b) => Math.abs(n - b) > b * 0.08);
    if (n > 0 && far) {
      const ok = labels[bounds.filter((b) => n >= b).length];
      qs.push(["¿Cuántas referencias hay publicadas hoy en la página de Pitsneakers?", ok, others(ok, labels)]);
    }
  } catch {
    // Sin catálogo no hay pregunta de conteo; las demás siguen.
  }
  return qs;
}
