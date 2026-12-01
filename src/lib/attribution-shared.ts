/**
 * De dónde llegó la visita (anuncio, correo…): sale de las etiquetas `utm_*` del enlace con el que entró a la página.
 * Se guarda en una cookie propia durante 30 días como `fuente|campaña|pieza` y viaja con el pedido, para saber
 * qué anuncio trajo cada venta. La última visita con etiquetas manda sobre las anteriores.
 */
export const SRC_COOKIE = "pit_src";
export const SRC_MAX_AGE = 60 * 60 * 24 * 30;

const part = (v: string | null | undefined) =>
  String(v ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

/** Arma `fuente|campaña|pieza` a partir de la dirección de llegada. "" si el enlace no trae etiquetas. */
export function sourceFromParams(q: URLSearchParams): string {
  let source = part(q.get("utm_source"));
  const campaign = part(q.get("utm_campaign"));
  const content = part(q.get("utm_content"));
  // Clic en Facebook o Instagram sin etiquetas (una publicación, el perfil): al menos se sabe que vino de Meta.
  if (!source && q.get("fbclid")) source = "meta";
  if (!source) return "";
  return [source, campaign, content].join("|");
}

/** Limpia lo que venga en la cookie (la puede escribir cualquiera): solo deja el formato esperado. */
export function cleanSource(raw: string | null | undefined): string {
  let v = String(raw ?? "");
  try {
    v = decodeURIComponent(v);
  } catch {
    return "";
  }
  const [source, campaign, content] = v.split("|").map(part);
  if (!source) return "";
  return [source, campaign ?? "", content ?? ""].join("|");
}

const SOURCE_NAME: Record<string, string> = { meta: "Anuncio de Meta", facebook: "Facebook", instagram: "Instagram", correo: "Correo", whatsapp: "WhatsApp", google: "Google", tiktok: "TikTok" };
const words = (s: string) => s.replace(/[_-]+/g, " ").trim();

/** Texto para el panel y los correos del equipo: "Anuncio de Meta · ventas videos dic26 · regalo abuela". */
export function sourceLabel(src: string): string {
  const [source, campaign, content] = cleanSource(src).split("|");
  if (!source) return "";
  return [SOURCE_NAME[source] ?? words(source), words(campaign ?? ""), words(content ?? "")].filter(Boolean).join(" · ");
}

/** Pieza concreta (el video o la foto del anuncio); si el enlace no la trae, la campaña. */
export function sourcePiece(src: string): string {
  const [source, campaign, content] = cleanSource(src).split("|");
  return words(content || campaign || "") || (SOURCE_NAME[source ?? ""] ?? words(source ?? ""));
}

/** Origen para una venta cerrada por WhatsApp: lo que decía la "Ref. anuncio" del mensaje del cliente, escrito a mano por el equipo. */
export function manualSource(ref: string): string {
  const piece = part(ref.replace(/^\(?\s*ref\.?\s*(anuncio)?\s*:?/i, ""));
  return piece ? `meta||${piece}` : "";
}

/** Clave para sumar ventas por anuncio: la fuente y la pieza, sin importar la campaña (el mismo video puede estar en varias). */
export function sourceKey(src: string): string {
  const [source, campaign, content] = cleanSource(src).split("|");
  return source ? `${source}||${content || campaign || ""}` : "";
}

/** Coletilla que se agrega al mensaje de WhatsApp de quien llegó por un anuncio, para saber cuál fue. */
export function sourceTag(src: string): string {
  const [source] = cleanSource(src).split("|");
  if (!source) return "";
  return `(Ref. ${source === "meta" ? "anuncio" : words(source)}: ${sourcePiece(src)})`;
}
