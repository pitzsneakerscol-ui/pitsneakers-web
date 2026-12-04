/**
 * La historia de cada modelo (silueta): año, quién lo diseñó y un dato. Se muestra en la ficha del par y sirve para
 * reconocer "otros colores de este modelo". Todos los datos se verificaron con búsqueda web el 4 dic 2026 (Nike, Adidas,
 * GOAT, Wikipedia, Complex, Sotheby's, Highsnobiety…). Regla de la casa: aquí no entra nada que no esté comprobado;
 * si de un modelo solo se sabe el nombre, va sin año ni dato y solo agrupa colores.
 * El orden importa: lo más específico primero (SB Dunk antes que Dunk, Air Max 95 antes que Air Max 1).
 */
export interface ModelStory {
  /** Identificador de la silueta: los pares con el mismo `key` son colores del mismo modelo. */
  key: string;
  /** Nombre como se le dice al modelo. */
  name: string;
  match: RegExp;
  /** Año (o época) en que salió por primera vez. */
  since?: string;
  designer?: string;
  /** Un dato corto y comprobado. */
  fact?: string;
}

export const MODEL_STORIES: ModelStory[] = [
  { key: "sb-dunk", name: "Nike SB Dunk", match: /\b(sb dunk|dunk sb)\b/i, since: "2002", fact: "Nike SB arrancó en 2002 de la mano de Sandy Bodecker: tomó el Dunk de baloncesto y lo llevó al skate." },
  { key: "dunk", name: "Nike Dunk", match: /\bdunk\b/i, since: "1985", designer: "Peter Moore", fact: "Nació para el baloncesto universitario de Estados Unidos: cada equipo tenía el suyo con sus colores." },
  { key: "jordan-1", name: "Air Jordan 1", match: /\bjordan 1\b/i, since: "1985", designer: "Peter Moore", fact: "El primer tenis con el nombre de Michael Jordan. Llegó a las tiendas en abril de 1985." },
  { key: "jordan-3", name: "Air Jordan 3", match: /\bjordan 3\b/i, since: "1988", designer: "Tinker Hatfield", fact: "El primer Jordan de Tinker Hatfield: estrenó el logo Jumpman y la cámara de aire a la vista." },
  { key: "jordan-4", name: "Air Jordan 4", match: /\bjordan 4\b/i, since: "1989", designer: "Tinker Hatfield", fact: "Fue el primer Jordan que se vendió en todo el mundo." },
  { key: "jordan-5", name: "Air Jordan 5", match: /\bjordan 5\b/i, since: "1990", designer: "Tinker Hatfield", fact: "Los “dientes de tiburón” de la suela vienen de un avión de combate P-51 Mustang." },
  { key: "jordan-6", name: "Air Jordan 6", match: /\bjordan 6\b/i, since: "1991", designer: "Tinker Hatfield", fact: "Con este modelo Michael Jordan ganó su primer campeonato de la NBA." },
  { key: "jordan-11", name: "Air Jordan 11", match: /\bjordan 11\b/i, since: "1995", designer: "Tinker Hatfield", fact: "Llevó el charol a una cancha de baloncesto." },
  { key: "jordan-12", name: "Air Jordan 12", match: /\bjordan 12\b/i },
  { key: "air-force-1", name: "Nike Air Force 1", match: /\bair force (1|one)\b|\baf1\b/i, since: "1982", designer: "Bruce Kilgore", fact: "Fue el primer tenis de baloncesto con cámara de aire Nike Air." },
  { key: "air-max-95", name: "Nike Air Max 95", match: /\bair max 95\b/i, since: "1995", designer: "Sergio Lozano", fact: "Su diseño se inspira en el cuerpo humano: la suela es la columna y las capas, los músculos." },
  { key: "air-max-90", name: "Nike Air Max 90", match: /\bair max 90\b/i },
  { key: "air-max-97", name: "Nike Air Max 97", match: /\bair max 97\b/i },
  { key: "air-max-1", name: "Nike Air Max 1", match: /\bair max 1(?!\d)/i, since: "1987", designer: "Tinker Hatfield", fact: "El primero con la cámara de aire a la vista; la idea salió del Centro Pompidou de París." },
  { key: "samba", name: "Adidas Samba", match: /\bsamba\b/i, since: "1949", designer: "Adi Dassler", fact: "Nació para jugar fútbol en canchas congeladas." },
  { key: "gazelle", name: "Adidas Gazelle", match: /\bgazelle\b/i, since: "1966", fact: "Nació como tenis de entrenamiento." },
  { key: "campus", name: "Adidas Campus", match: /\bcampus\b/i, since: "Años 70", fact: "Empezó a comienzos de los 70 como “Tournament”, un tenis de baloncesto; hacia 1980 pasó a llamarse Campus." },
  { key: "forum", name: "Adidas Forum", match: /\bforum\b/i, since: "1984", designer: "Jacques Chassaing", fact: "Tenis de baloncesto con correa cruzada en el tobillo. Michael Jordan lo usó en las pruebas olímpicas de 1984." },
  { key: "superstar", name: "Adidas Superstar", match: /\bsuperstar\b/i },
  { key: "yeezy-350", name: "Yeezy Boost 350", match: /\byeezy (boost )?350\b/i, since: "2015", fact: "El primer color, Turtle Dove, salió en junio de 2015." },
  { key: "yeezy-700", name: "Yeezy 700", match: /\byeezy (boost )?700\b/i, since: "2017", fact: "Debutó en 2017 con el color Wave Runner." },
  { key: "yeezy-500", name: "Yeezy 500", match: /\byeezy 500\b/i, since: "2018", fact: "Llegó en 2018; su primer color fue el Blush." },
  { key: "yeezy-slide", name: "Yeezy Slide", match: /\byeezy slide\b/i, since: "2019", fact: "Salió en diciembre de 2019." },
  { key: "yeezy-foam", name: "Yeezy Foam Runner", match: /\bfoam (rnr|runner)\b/i, since: "2020", fact: "Salió en junio de 2020 con el color Ararat." },
  { key: "nb-550", name: "New Balance 550", match: /new balance.*\b550\b/i, since: "1989", designer: "Steven Smith", fact: "Nació como tenis de baloncesto y casi se olvida; volvió en 2020 de la mano de Aimé Leon Dore." },
  { key: "nb-990", name: "New Balance 990", match: /\b990(v\d)?\b/i, since: "1982", fact: "Fue el primer tenis de correr que costó 100 dólares." },
  { key: "nb-1906", name: "New Balance 1906", match: /\b1906r?\b/i, fact: "El nombre viene del año en que se fundó New Balance: 1906." },
  { key: "kayano-14", name: "Asics Gel-Kayano 14", match: /\bkayano 14\b/i, since: "2008", designer: "Hidenori Yamashita", fact: "Fue el primer Kayano que no diseñó Toshikazu Kayano, el creador de la línea." },
  { key: "gel-lyte-3", name: "Asics Gel-Lyte III", match: /\bgel.?lyte (3|iii)\b/i, since: "1990", designer: "Shigeyuki Mitsui" },
  { key: "xt-6", name: "Salomon XT-6", match: /\bxt-?6\b/i, since: "2013", fact: "Nació para carreras de montaña de larga distancia, para atletas como Kilian Jornet." },
  // Solo agrupan colores (sin historia comprobada todavía).
  { key: "mind-001", name: "Nike Mind 001", match: /\bmind 001\b/i },
  { key: "mind-002", name: "Nike Mind 002", match: /\bmind 002\b/i },
  { key: "jellyfish", name: "Adidas Jellyfish", match: /\bjellyfish\b/i },
  { key: "vomero", name: "Nike Vomero", match: /\bvomero\b/i },
  { key: "kobe", name: "Nike Kobe", match: /\bkobe\b/i },
];

/** La silueta de un par, por su marca y nombre; undefined si no se reconoce. */
export function modelStoryOf(p: { brand: string; name: string; category?: string }): ModelStory | undefined {
  if (p.category && p.category !== "sneakers") return undefined;
  const text = `${p.brand} ${p.name}`;
  return MODEL_STORIES.find((m) => m.match.test(text));
}

/** Código de estilo del fabricante, si viene en la descripción del par ("Código de estilo DH9765-100"). */
export function styleCodeOf(descriptions: string[]): string | undefined {
  for (const d of descriptions) {
    const m = /c[oó]digo de estilo:?\s+([A-Z0-9][A-Z0-9 -]{3,14}[A-Z0-9])/i.exec(d);
    if (m) return m[1].trim().toUpperCase();
  }
  return undefined;
}
