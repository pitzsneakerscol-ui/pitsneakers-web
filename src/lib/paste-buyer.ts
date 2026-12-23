import { DEPARTMENTS } from "@/lib/shipping-shared";

/**
 * Lee los datos que un cliente manda por el chat (nombre, cédula, celular, dirección, ciudad…) y los separa en los
 * campos del pedido. Entiende líneas con etiqueta ("Nombre: Juan") y líneas sueltas. Sin dependencias del servidor.
 * Lo que no reconoce queda en `sobrante` para que quien crea el pedido lo vea y no se pierda.
 */
export interface PastedBuyer {
  name: string;
  email: string;
  phone: string;
  document: string;
  department: string;
  city: string;
  address: string;
  complement: string;
  postal: string;
  notes: string;
  sobrante: string[];
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s:;,.\-–*•]+|[\s;,\-–*•]+$/g, "").trim();
const title = (s: string) => s.toLowerCase().replace(/(^|[\s\-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

/** Ciudades frecuentes → su departamento (para llenarlo aunque el cliente solo escriba la ciudad). */
const CITY_DEPT: Record<string, string> = {
  bogota: "Bogotá D.C.", medellin: "Antioquia", envigado: "Antioquia", itagui: "Antioquia", bello: "Antioquia", sabaneta: "Antioquia", rionegro: "Antioquia", "la estrella": "Antioquia", copacabana: "Antioquia", apartado: "Antioquia",
  cali: "Valle del Cauca", palmira: "Valle del Cauca", buenaventura: "Valle del Cauca", tulua: "Valle del Cauca", jamundi: "Valle del Cauca", buga: "Valle del Cauca", cartago: "Valle del Cauca", yumbo: "Valle del Cauca",
  barranquilla: "Atlántico", soledad: "Atlántico", "puerto colombia": "Atlántico", malambo: "Atlántico",
  cartagena: "Bolívar", turbaco: "Bolívar", magangue: "Bolívar",
  bucaramanga: "Santander", floridablanca: "Santander", giron: "Santander", piedecuesta: "Santander", barrancabermeja: "Santander", "san gil": "Santander",
  cucuta: "Norte de Santander", "villa del rosario": "Norte de Santander", "los patios": "Norte de Santander", ocana: "Norte de Santander", pamplona: "Norte de Santander",
  pereira: "Risaralda", dosquebradas: "Risaralda", "santa rosa de cabal": "Risaralda",
  manizales: "Caldas", villamaria: "Caldas", "la dorada": "Caldas", chinchina: "Caldas",
  armenia: "Quindío", calarca: "Quindío", montenegro: "Quindío",
  ibague: "Tolima", espinal: "Tolima", melgar: "Tolima",
  "santa marta": "Magdalena", cienaga: "Magdalena",
  villavicencio: "Meta", acacias: "Meta", granada: "Meta",
  pasto: "Nariño", ipiales: "Nariño", tumaco: "Nariño",
  neiva: "Huila", pitalito: "Huila", garzon: "Huila",
  monteria: "Córdoba", lorica: "Córdoba", cerete: "Córdoba",
  valledupar: "Cesar", aguachica: "Cesar",
  popayan: "Cauca", "santander de quilichao": "Cauca",
  sincelejo: "Sucre", corozal: "Sucre",
  tunja: "Boyacá", duitama: "Boyacá", sogamoso: "Boyacá", chiquinquira: "Boyacá", paipa: "Boyacá",
  riohacha: "La Guajira", maicao: "La Guajira",
  yopal: "Casanare", aguazul: "Casanare",
  florencia: "Caquetá", quibdo: "Chocó", arauca: "Arauca", mocoa: "Putumayo", leticia: "Amazonas", "san andres": "San Andrés y Providencia",
  inirida: "Guainía", "san jose del guaviare": "Guaviare", mitu: "Vaupés", "puerto carreno": "Vichada",
  soacha: "Cundinamarca", chia: "Cundinamarca", zipaquira: "Cundinamarca", facatativa: "Cundinamarca", fusagasuga: "Cundinamarca", girardot: "Cundinamarca", mosquera: "Cundinamarca", madrid: "Cundinamarca", funza: "Cundinamarca", cajica: "Cundinamarca", cota: "Cundinamarca", "la calera": "Cundinamarca", tocancipa: "Cundinamarca", sopo: "Cundinamarca", tabio: "Cundinamarca", tenjo: "Cundinamarca",
};

const DEPT_BY_PLAIN = new Map<string, string>([
  ...DEPARTMENTS.map((d) => [plain(d), d] as [string, string]),
  ["bogota", "Bogotá D.C."], ["bogota dc", "Bogotá D.C."], ["valle", "Valle del Cauca"], ["guajira", "La Guajira"], ["san andres", "San Andrés y Providencia"], ["norte santander", "Norte de Santander"],
]);

/** Etiquetas que la gente escribe antes de cada dato. El orden importa: las más específicas van primero. */
const LABELS: [keyof Omit<PastedBuyer, "sobrante">, RegExp][] = [
  ["postal", /^(codigo postal|cod postal|c postal|postal|zip)\b/],
  ["email", /^(correo electronico|correo|e ?mail|mail)\b/],
  ["document", /^(numero de cedula|numero de documento|numero de identificacion|cedula de ciudadania|cedula|documento|identificacion|c c|cc|nit|id)\b/],
  ["phone", /^(numero de celular|numero de telefono|numero de contacto|numero de whatsapp|celular|telefono|tel|cel|whatsapp|wpp|contacto|movil|numero)\b/],
  ["department", /^(departamento|depto|dpto|dep)\b/],
  ["city", /^(ciudad o municipio|ciudad municipio|ciudad|municipio|destino)\b/],
  ["complement", /^(barrio|apto|apartamento|torre|conjunto|complemento|unidad|edificio|interior|casa|piso|bloque|oficina)\b/],
  ["address", /^(direccion de entrega|direccion de envio|direccion completa|direccion|dir|domicilio)\b/],
  ["notes", /^(indicaciones|observaciones|observacion|nota|notas|referencia|punto de referencia|quien recibe|recibe)\b/],
  ["name", /^(nombre completo|nombres y apellidos|nombre y apellido|nombre y apellidos|nombres|nombre|destinatario|a nombre de|cliente)\b/],
];

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const ADDRESS = /\b(calle|cll|cl|carrera|cra|kra|kr|cr|avenida|av|avda|diagonal|diag|dg|transversal|transv|tv|circular|circ|autopista|aut|manzana|mz|vereda|via|kilometro|km)\b\.?\s*\d|#\s*\d+\s*[a-z]?\s*-\s*\d+/i;
const COMPLEMENT = /\b(barrio|apto|apartamento|torre|conjunto|edificio|interior|casa|piso|bloque|oficina|local|unidad|etapa)\b/i;

function phoneOf(s: string): string {
  const d = s.replace(/\D/g, "");
  const m = d.match(/(?:57)?(3\d{9})$/) ?? d.match(/(?:57)?(3\d{9})/);
  if (m) return m[1];
  return d.length === 7 || d.length === 10 ? d : "";
}

function cityOf(s: string): { city: string; department: string } | null {
  const p = plain(s);
  if (!p) return null;
  for (const [key, dept] of Object.entries(CITY_DEPT)) {
    if (p === key || p.startsWith(key + " ") || p.endsWith(" " + key) || p.includes(" " + key + " ")) {
      // Se toma la ciudad tal como la escribió (con sus tildes), sin lo que venga pegado ("Cali valle" → "Cali").
      const words = s.split(/[\s,\-–/()]+/).filter(Boolean);
      const n = key.split(" ").length;
      let found = "";
      for (let i = 0; i + n <= words.length; i++) if (plain(words.slice(i, i + n).join(" ")) === key) found = words.slice(i, i + n).join(" ");
      return { city: key === "bogota" ? "Bogotá" : title(found || key), department: dept };
    }
  }
  return null;
}

function deptOf(s: string): string {
  const p = plain(s);
  if (DEPT_BY_PLAIN.has(p)) return DEPT_BY_PLAIN.get(p)!;
  for (const [key, dept] of DEPT_BY_PLAIN) if (key.length > 4 && (p.endsWith(" " + key) || p.startsWith(key + " "))) return dept;
  return "";
}

/** Separa "dirección, barrio/apto" cuando vienen pegados en la misma línea. */
function splitAddress(s: string): { address: string; complement: string } {
  // "Manzana 4 casa 12": la casa hace parte de la dirección; ahí solo se separa el barrio.
  const m = /^\s*(manzana|mz)\b/i.test(s) ? s.match(/\bbarrio\b/i) : s.match(COMPLEMENT);
  if (m && m.index && m.index > 6) return { address: tidy(s.slice(0, m.index)), complement: tidy(s.slice(m.index)) };
  return { address: tidy(s), complement: "" };
}

export function parsePastedBuyer(raw: string): PastedBuyer {
  const out: PastedBuyer = { name: "", email: "", phone: "", document: "", department: "", city: "", address: "", complement: "", postal: "", notes: "", sobrante: [] };
  const put = (k: keyof Omit<PastedBuyer, "sobrante">, v: string) => {
    if (!v) return;
    if (!out[k]) out[k] = v;
    else if (k === "complement" || k === "notes") out[k] = `${out[k]}, ${v}`;
  };
  const setCity = (value: string) => {
    const parts = value.split(/[,\-–/]/).map(tidy).filter(Boolean);
    const known = cityOf(value);
    const dept = parts.map(deptOf).find(Boolean) ?? "";
    // "Medellín, Antioquia" → la primera parte que no sea un departamento es la ciudad.
    const cityPart = parts.find((p) => !deptOf(p) || plain(p) === "bogota" || CITY_DEPT[plain(p)]) ?? parts[0] ?? "";
    put("city", known ? known.city : title(cityPart));
    put("department", dept || known?.department || "");
  };

  const lines = raw
    .replace(/\r/g, "")
    // WhatsApp: "[10:21, 23/12/2026] Juan: texto" → se queda con el texto.
    .split("\n")
    .map((l) => l.replace(/^\s*\[[^\]]{4,30}\]\s*[^:]{1,40}:\s*/, "").replace(/[*_~`]/g, ""))
    // Todo en un solo renglón separado por comas ("Juan Pérez, cc 123, cel 300..., Cra 7 # 45-10, Bogotá") → un dato por renglón.
    .flatMap((l) => (l.split(",").length >= 4 ? l.split(",") : [l]))
    .map(tidy)
    .filter(Boolean);

  const loose: string[] = [];
  for (const line of lines) {
    const sep = line.search(/[:=]|\s[-–]\s/);
    const head = plain(sep > 0 ? line.slice(0, sep) : line);
    const label = sep > 0 && sep <= 34 ? LABELS.find(([, re]) => re.test(head) && head.replace(re, "").trim().split(" ").filter(Boolean).length <= 3) : undefined;
    if (label) {
      const value = tidy(line.slice(sep + 1));
      if (!value) continue;
      const k = label[0];
      if (k === "email") put("email", (value.match(EMAIL)?.[0] ?? "").toLowerCase());
      else if (k === "phone") put("phone", phoneOf(value) || value.replace(/\D/g, "").slice(-10));
      else if (k === "document") put("document", value.replace(/\D/g, "").slice(0, 14));
      else if (k === "postal") put("postal", value.replace(/\D/g, "").slice(0, 6));
      else if (k === "department") put("department", deptOf(value) || "");
      else if (k === "city") setCity(value);
      else if (k === "address") {
        const a = splitAddress(value);
        put("address", a.address);
        put("complement", a.complement);
      } else if (k === "complement") put("complement", /^(barrio)\b/.test(head) ? `Barrio ${value}` : `${title(head.split(" ")[0])} ${value}`);
      else if (k === "name") put("name", title(value));
      else put("notes", value);
      continue;
    }
    // Etiqueta sin dos puntos: "CC 79456123", "Tel 300 111 2233", "Cel: ..." ya se leyó arriba.
    const bare = plain(line).match(/^(cc|c c|cedula|documento|tel|telefono|cel|celular|whatsapp|wpp|codigo postal|postal)\s+([\d ]{6,})$/);
    if (bare) {
      const num = bare[2].replace(/\D/g, "");
      if (/^(cc|c c|cedula|documento)$/.test(bare[1])) put("document", num.slice(0, 14));
      else if (/postal/.test(bare[1])) put("postal", num.slice(0, 6));
      else put("phone", phoneOf(num) || num.slice(-10));
      continue;
    }
    loose.push(line);
  }

  // Líneas sin etiqueta: se reconocen por la forma del dato.
  for (const line of loose) {
    const email = line.match(EMAIL)?.[0];
    if (email && !out.email) {
      out.email = email.toLowerCase();
      continue;
    }
    const digitsOnly = line.replace(/[\s.\-+()]/g, "");
    if (/^\d+$/.test(digitsOnly)) {
      const ph = phoneOf(digitsOnly);
      if (ph && ph.length === 10 && ph.startsWith("3") && !out.phone) out.phone = ph;
      else if (digitsOnly.length === 6 && !out.postal && (out.document || out.address)) out.postal = digitsOnly;
      else if (digitsOnly.length >= 6 && digitsOnly.length <= 11 && !out.document) out.document = digitsOnly;
      else out.sobrante.push(line);
      continue;
    }
    if (ADDRESS.test(line) && !out.address) {
      const a = splitAddress(line);
      out.address = a.address;
      put("complement", a.complement);
      continue;
    }
    if (COMPLEMENT.test(line) && /^(barrio|apto|apartamento|torre|conjunto|edificio|interior|casa|piso|bloque|oficina|local|unidad|etapa)\b/i.test(line)) {
      put("complement", line);
      continue;
    }
    const known = cityOf(line);
    const dept = deptOf(line);
    if ((known || dept) && !out.city && line.split(" ").length <= 6) {
      if (known) setCity(line);
      else put("department", dept);
      continue;
    }
    if (dept && !out.department && line.split(" ").length <= 4) {
      out.department = dept;
      continue;
    }
    if (!out.name && /^[\p{L} .'’-]{5,60}$/u.test(line) && line.trim().split(/\s+/).length >= 2 && line.trim().split(/\s+/).length <= 6) {
      out.name = title(line);
      continue;
    }
    out.sobrante.push(line);
  }

  if (!out.department && out.city) out.department = cityOf(out.city)?.department ?? "";
  return out;
}
