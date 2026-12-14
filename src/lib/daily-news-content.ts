// Arma el correo diario de novedades a partir del catálogo. Sin dependencias de servidor: sirve para enviar y para la vista previa.
import { dailyNews, newsOverrides, type NewsSlot } from "@/config/daily-news";
import { groupConditions, groupPriceRange, groupPromo, groupSizes } from "@/lib/grouping";
import { modelStoryOf } from "@/lib/model-stories";
import type { ProductGroup } from "@/types/product";

const HOUR = 3_600_000;
/** Bogotá no cambia de hora: siempre UTC-5. */
const BOGOTA_OFFSET = 5 * HOUR;

export interface NewsPlan {
  slot: NewsSlot;
  /** Día en Bogotá: 2026-12-14. */
  dateKey: string;
  /** Nombre de campaña (con él se recuerda a quién ya se le envió). */
  campaign: string;
  /** Momento en que debe llegar el correo. */
  sendAt: number;
  /** Los pares que entraron en este rango son "lo nuevo" de este correo. */
  windowStart: number;
  windowEnd: number;
}

/** El correo de un turno para el día (de Bogotá) en que cae `now`. */
export function newsPlan(slot: NewsSlot, now: number): NewsPlan {
  const local = new Date(now - BOGOTA_OFFSET);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + BOGOTA_OFFSET;
  const at = (hour: number) => midnight + hour * HOUR;
  const lead = dailyNews.leadMinutes * 60_000;
  const dateKey = local.toISOString().slice(0, 10);
  const { am, pm } = { ...dailyNews.hours, ...newsOverrides[dateKey] };
  return {
    slot,
    dateKey,
    campaign: `novedades-${dateKey}-${slot}`,
    sendAt: at(slot === "am" ? am : pm),
    // Los cortes van a la hora en que corre la tarea: cada par cae en un solo correo.
    windowStart: slot === "am" ? at(pm) - 24 * HOUR - lead : at(am) - lead,
    windowEnd: slot === "am" ? at(am) - lead : at(pm) - lead,
  };
}

/** El turno que hoy (fecha de Bogotá) tiene una hora distinta a la de siempre, o null si hoy no hay cambios. */
export function extraSlot(now: number): NewsSlot | null {
  const today = newsOverrides[new Date(now - BOGOTA_OFFSET).toISOString().slice(0, 10)];
  return today ? ((Object.keys(today) as NewsSlot[])[0] ?? null) : null;
}

export interface NewsEmail {
  campaign: string;
  subject: string;
  body: string;
  /** Cuántos pares del correo son nuevos (entraron desde el correo anterior). */
  fresh: number;
  /** Tema de la selección cuando no todo es nuevo ("" si todo el correo son pares nuevos). */
  theme: string;
  slugs: string[];
}

const cop = (n: number) => `$${n.toLocaleString("es-CO")}`;
/** El formato del correo separa con | y encierra con [ ]: esos caracteres no pueden ir dentro de un nombre. */
const clean = (s: string) => s.replace(/[|[\]]/g, " ").replace(/\s+/g, " ").trim();
const FILE = /^\/products\/([A-Za-z0-9][A-Za-z0-9._-]{0,80}\.(?:webp|png|jpe?g))$/;

/** Foto del par lista para correo (sobre el gris de las tarjetas); "" si el par no tiene una foto que sirva. */
function photo(g: ProductGroup, width: number): string {
  const src = g.images[0] ?? "";
  const m = FILE.exec(src);
  if (m) return `{{web}}/api/email-foto?f=${m[1]}&w=${width}&bg=f5f5f5`;
  return /^https:\/\/[^\s"'<>|\]]+$/.test(src) ? src : "";
}

function sizesLine(g: ProductGroup): string {
  const sizes = groupSizes(g);
  const us = g.category === "sneakers" ? " US" : "";
  const cond = groupConditions(g);
  const state = cond.length > 1 ? "Nuevo y usado" : cond[0] === "usado" ? "Usado" : "Nuevo";
  let tallas = "";
  if (sizes.length === 1) tallas = `Talla ${sizes[0]}${us}`;
  else if (sizes.length === 2) tallas = `Tallas ${sizes[0]} y ${sizes[1]}${us}`;
  else if (sizes.length === 3) tallas = `Tallas ${sizes[0]}, ${sizes[1]} y ${sizes[2]}${us}`;
  else if (sizes.length > 3) tallas = `${sizes.length} tallas disponibles`;
  return [tallas, state].filter(Boolean).join(" · ");
}

function priceLine(g: ProductGroup): string {
  const { min, max } = groupPriceRange(g);
  return max > min ? `Desde ${cop(min)}` : cop(min);
}

/** Orden estable que cambia con la semilla (el día y el turno): la selección rota sin repetir siempre los mismos pares. */
function shuffled<T extends { groupSlug: string }>(list: T[], seed: string): T[] {
  const hash = (s: string) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  return [...list].sort((a, b) => hash(`${seed}|${a.groupSlug}`) - hash(`${seed}|${b.groupSlug}`) || a.groupSlug.localeCompare(b.groupSlug));
}

interface Theme {
  key: string;
  /** Línea chica sobre el titular. */
  label: string;
  /** Subtítulo de la cuadrícula. */
  title: string;
  /** Frase del saludo. */
  intro: string;
  /** Cómo empieza el asunto. */
  subject: string;
  pick: (pool: ProductGroup[]) => ProductGroup[];
}

const FAMILIES: { name: string; test: (g: ProductGroup) => boolean }[] = [
  { name: "Jordan", test: (g) => g.brand === "Jordan" },
  { name: "Nike", test: (g) => g.brand === "Nike" },
  { name: "Adidas", test: (g) => g.brand.startsWith("Adidas") },
  { name: "New Balance", test: (g) => g.brand.startsWith("New Balance") },
  { name: "Asics", test: (g) => g.brand.startsWith("Asics") },
];

function themes(turn: number): Theme[] {
  const family = FAMILIES[Math.floor(turn / 5) % FAMILIES.length];
  return [
    { key: "sale", label: "Sale en Pitsneakers", title: "Pares con precio rebajado", intro: "estos pares están hoy con precio rebajado.", subject: "En Sale hoy", pick: (p) => p.filter((g) => groupPromo(g) !== null) },
    { key: "historia", label: "Pares con historia", title: "Más pares con historia", intro: "hoy te contamos la historia de un par que tenemos en stock.", subject: "La historia de este par", pick: (p) => p.filter((g) => Boolean(modelStoryOf(g)?.fact)) },
    { key: "precio", label: "En stock hoy", title: "Por menos de $600.000", intro: "estos pares están por menos de $600.000.", subject: "Por menos de $600.000", pick: (p) => p.filter((g) => groupPriceRange(g).min <= 600_000) },
    { key: "marca", label: `${family.name} en stock`, title: `${family.name} disponibles hoy`, intro: `esto es lo que tenemos hoy de ${family.name}.`, subject: `${family.name} en stock`, pick: (p) => p.filter(family.test) },
    { key: "vitrina", label: "Lo más exclusivo", title: "Las joyas de la vitrina", intro: "estos son algunos de los pares más exclusivos que tenemos hoy.", subject: "Lo más exclusivo de la vitrina", pick: (p) => [...p].sort((a, b) => groupPriceRange(b).max - groupPriceRange(a).max).slice(0, 40) },
  ];
}

const GENERIC: Omit<Theme, "pick"> = { key: "stock", label: "En stock hoy", title: "También en stock", intro: "esto es parte de lo que hay hoy en la página.", subject: "En stock hoy" };

/**
 * El correo de un turno. Primero van los pares que entraron desde el correo anterior; lo que falte para llenar la cuadrícula
 * sale de una selección del stock que cambia cada turno (sale, pares con historia, por precio, por marca, lo más exclusivo).
 * Devuelve null si el catálogo no alcanza para armar un correo decente.
 */
export function buildNewsEmail(groups: ProductGroup[], plan: NewsPlan): NewsEmail | null {
  const pool = groups.filter((g) => photo(g, 600) !== "" && g.variants.length > 0 && groupPriceRange(g).min > 0);
  const sneakers = pool.filter((g) => g.category === "sneakers");
  const total = 1 + dailyNews.gridPairs;
  if (sneakers.length < total) return null;

  const added = (g: ProductGroup) => new Date(g.dateAdded).getTime();
  const fresh = pool
    .filter((g) => added(g) >= plan.windowStart && added(g) < plan.windowEnd)
    .sort((a, b) => Number(b.category === "sneakers") - Number(a.category === "sneakers") || groupPriceRange(b).max - groupPriceRange(a).max)
    .slice(0, total);

  // El tema del turno: cuenta los turnos desde una fecha fija para que rote solo (dos por día).
  const day = Math.floor(Date.parse(`${plan.dateKey}T00:00:00Z`) / (24 * HOUR));
  const turn = day * 2 + (plan.slot === "pm" ? 1 : 0);
  const list = themes(turn);
  const seed = `${plan.dateKey}-${plan.slot}`;
  const notFresh = sneakers.filter((g) => !fresh.includes(g));
  let theme: Omit<Theme, "pick"> = list[turn % list.length];
  let extra = shuffled(list[turn % list.length].pick(notFresh), seed);
  if (extra.length < total) {
    theme = GENERIC;
    extra = shuffled(notFresh, seed);
  }

  const picks = [...fresh, ...extra].slice(0, total);
  const hero = picks[0];
  const rest = picks.slice(1);
  const heroFresh = fresh.includes(hero);
  const freshRest = rest.filter((g) => fresh.includes(g));
  const otherRest = rest.filter((g) => !fresh.includes(g));

  const link = (g: ProductGroup) => `{{web}}/producto/${g.groupSlug}?utm_source=correo&utm_medium=email&utm_campaign=${plan.campaign}`;
  const catalog = `{{web}}/sneakers?utm_source=correo&utm_medium=email&utm_campaign=${plan.campaign}`;
  const tile = (g: ProductGroup) => `[par: ${photo(g, 600)} | ${clean(g.brand)} | ${clean(g.name)} | ${sizesLine(g)} | ${priceLine(g)} | ${link(g)}]`;

  const story = modelStoryOf(hero);
  const heroName = clean(hero.name);
  const lines: string[] = [
    "[diseno: grilla]",
    "",
    `[imagen: ${photo(hero, 1100)} | ${clean(`${hero.brand} ${hero.name}`)} | ${link(hero)}]`,
    "",
    `[etiqueta: ${heroFresh ? "Nuevo en Pitsneakers" : theme.label}]`,
    "",
    `# ${heroName}`,
    "",
    `Hola {{nombre}}, ${heroFresh ? (fresh.length > 1 ? "esto es lo que acaba de entrar a la página." : "este par acaba de entrar a la página.") : theme.intro} Todo verificado, par a par.`,
    "",
    `**${clean(hero.brand)}** · ${sizesLine(hero)} · **${priceLine(hero)}**`,
  ];
  const since = story?.since ? (/^a/i.test(story.since) ? `los ${story.since.toLowerCase()}` : story.since) : "";
  if (story?.fact) lines.push("", `> ${since ? `${story.name}, desde ${since}. ` : ""}${story.fact}`);
  lines.push("", `[boton: Ver el par | ${link(hero)}]`);
  if (freshRest.length) lines.push("", "---", "", "## Lo que acaba de entrar", "", ...freshRest.map(tile));
  if (otherRest.length) lines.push("", "---", "", `## ${heroFresh || freshRest.length ? GENERIC.title : theme.title}`, "", ...otherRest.map(tile));
  lines.push("", `[boton: Ver todo el catálogo | ${catalog}]`, "", "Casi todos nuestros pares son únicos: cuando se vende, se va.");

  const more = picks.length - 1;
  const subject = heroFresh
    ? fresh.length > 1
      ? `Nuevo en Pitsneakers: ${heroName} y ${fresh.length - 1} ${fresh.length - 1 === 1 ? "par" : "pares"} más`
      : `Nuevo en Pitsneakers: ${clean(`${hero.brand} ${hero.name}`)}`
    : `${theme.subject}: ${heroName} y ${more} pares más`;

  return {
    campaign: plan.campaign,
    subject: subject.slice(0, 150),
    body: lines.join("\n"),
    fresh: fresh.length,
    theme: fresh.length >= total ? "" : theme.key,
    slugs: picks.map((g) => g.groupSlug),
  };
}
