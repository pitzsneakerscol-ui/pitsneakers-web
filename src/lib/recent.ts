/** Pares que la persona abrió hace poco: se guardan solo en su navegador (nada va al servidor). */
const KEY = "pits_recent";
const MAX = 12;

export function readRecent(): string[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string").slice(0, MAX) : [];
  } catch {
    return [];
  }
}

/** Anota un par como visto: pasa al primer lugar de la lista. */
export function pushRecent(slug: string): void {
  try {
    const next = [slug, ...readRecent().filter((s) => s !== slug)].slice(0, MAX);
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* sin almacenamiento: no se recuerda */
  }
}
