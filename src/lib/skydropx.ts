import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Cliente mínimo de la API PRO de Skydropx (https://pro.skydropx.com/es-MX/api-docs): cotizar, comprar la guía con los
 * créditos de la cuenta, leer número de guía y etiqueta, y consultar el saldo. Solo usa Interrapidísimo.
 *
 * Variables (Vercel):
 *  - SKYDROPX_CLIENT_ID / SKYDROPX_CLIENT_SECRET: Conexiones → API en Skydropx.
 *  - SKYDROPX_API_URL (opcional): por defecto https://api-pro.skydropx.com. Para pruebas, la URL de Sandbox que muestra su documentación.
 *  - SKYDROPX_ORIGIN_TEMPLATE_ID (opcional): id de la dirección de origen guardada en Skydropx. Si falta se usa la primera que tengas.
 *  - SKYDROPX_PARCEL (opcional): "largo x ancho x alto x kilos" en cm y kg. Por defecto 15x20x15x1 (la caja "CAJA PITS").
 *  - SKYDROPX_CARRIER (opcional): código de la transportadora. Por defecto interrapidisimo.
 */

const BASE = () => (process.env.SKYDROPX_API_URL ?? "").trim().replace(/\/$/, "") || "https://api-pro.skydropx.com";
export const CARRIER_CODE = () => (process.env.SKYDROPX_CARRIER ?? "").trim().toLowerCase() || "interrapidisimo";
export const CARRIER_LABEL = "Interrapidísimo";

export const isSkydropxConfigured = () =>
  Boolean((process.env.SKYDROPX_CLIENT_ID ?? "").trim() && (process.env.SKYDROPX_CLIENT_SECRET ?? "").trim());

export class SkydropxError extends Error {}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

// ---------- autenticación (el token dura ~2 h; se reutiliza mientras la instancia siga viva) ----------
let cached: { token: string; until: number } | null = null;

async function token(): Promise<string> {
  if (cached && cached.until > Date.now() + 60_000) return cached.token;
  const res = await fetch(`${BASE()}/api/v1/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: (process.env.SKYDROPX_CLIENT_ID ?? "").trim(),
      client_secret: (process.env.SKYDROPX_CLIENT_SECRET ?? "").trim(),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = obj(await res.json().catch(() => ({})));
  if (!res.ok || !str(data.access_token)) {
    throw new SkydropxError(res.status === 401 || res.status === 400 ? "Skydropx no aceptó las credenciales (revisa SKYDROPX_CLIENT_ID y SKYDROPX_CLIENT_SECRET)." : `Skydropx no respondió al iniciar sesión (${res.status}).`);
  }
  const ttl = num(data.expires_in) || 7200;
  cached = { token: str(data.access_token), until: Date.now() + ttl * 1000 };
  return cached.token;
}

/** Mensaje legible a partir de un error de la API (varía de forma entre endpoints). */
function apiMessage(data: Json, status: number): string {
  const errs = data.errors;
  const parts: string[] = [];
  if (Array.isArray(errs)) for (const e of errs) parts.push(typeof e === "string" ? e : str(obj(e).detail) || str(obj(e).message) || JSON.stringify(e));
  else if (errs && typeof errs === "object") for (const [k, v] of Object.entries(errs as Json)) parts.push(`${k}: ${Array.isArray(v) ? v.join(", ") : str(v) || JSON.stringify(v)}`);
  const msg = str(data.error) || str(data.message) || str(data.error_message);
  return [msg, ...parts].filter(Boolean).join(" · ").slice(0, 300) || `Skydropx respondió ${status}.`;
}

async function api(method: "GET" | "POST", path: string, body?: unknown, step = ""): Promise<{ status: number; data: Json }> {
  const res = await fetch(`${BASE()}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  const data = obj(await res.json().catch(() => ({})));
  if (res.status === 401) cached = null;
  if (!res.ok && res.status !== 202) {
    console.error(`[skydropx] ${method} ${path} → ${res.status}`, JSON.stringify(data).slice(0, 800));
    throw new SkydropxError(`${step ? `(${step}) ` : ""}${apiMessage(data, res.status)}`);
  }
  return { status: res.status, data };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- saldo ----------
export async function getCredits(): Promise<{ balance: number; currency: string }> {
  const { data } = await api("GET", "/api/v1/finance/credits");
  const d = obj(data.data);
  return { balance: num(d.balance), currency: str(d.currency) || "COP" };
}

// ---------- origen ----------
let originCache = "";
async function originTemplateId(): Promise<string> {
  const fixed = (process.env.SKYDROPX_ORIGIN_TEMPLATE_ID ?? "").trim();
  if (fixed) return fixed;
  if (originCache) return originCache;
  const { data } = await api("GET", "/api/v1/address_templates");
  const list = Array.isArray(data.data) ? data.data : Array.isArray(data.address_templates) ? data.address_templates : [];
  const id = str(obj(list[0]).id);
  if (!id) throw new SkydropxError("No encontré una dirección de origen en Skydropx. Guarda tu dirección en Skydropx (Direcciones) o define SKYDROPX_ORIGIN_TEMPLATE_ID.");
  return (originCache = id);
}

function parcel(): { length: number; width: number; height: number; weight: number } {
  const [l, w, h, kg] = (process.env.SKYDROPX_PARCEL ?? "").toLowerCase().split("x").map((x) => num(x.trim()));
  // Por defecto, la plantilla "CAJA PITS" de Skydropx: 15 x 20 x 15 cm, 1 kg.
  return { length: l > 0 ? l : 15, width: w > 0 ? w : 20, height: h > 0 ? h : 15, weight: kg > 0 ? kg : 1 };
}

// ---------- webhooks ----------
/**
 * Verifica que un aviso venga de Skydropx. Su panel (Conexiones → Webhooks) permite dos formas, ambas con la clave que
 * defines en SKYDROPX_WEBHOOK_SECRET: "Authorization: HMAC <firma>" (SHA-512 en hexadecimal sobre el cuerpo exacto,
 * recomendada) o "Authorization: Bearer <clave>". Si le cambias el nombre al encabezado, ponlo en SKYDROPX_WEBHOOK_HEADER.
 */
export function webhookHeaderName(): string {
  return (process.env.SKYDROPX_WEBHOOK_HEADER ?? "").trim().toLowerCase() || "authorization";
}

export function verifyWebhook(rawBody: string, headerValue: string | null): boolean {
  const secret = (process.env.SKYDROPX_WEBHOOK_SECRET ?? "").trim();
  if (!secret || !headerValue) return false;
  const same = (a: string, b: string) => {
    const x = Buffer.from(a);
    const y = Buffer.from(b);
    return x.length === y.length && timingSafeEqual(x, y);
  };
  const v = headerValue.trim();
  if (/^hmac /i.test(v)) return same(v.slice(5).trim().toLowerCase(), createHmac("sha512", secret).update(rawBody).digest("hex"));
  if (/^bearer /i.test(v)) return same(v.slice(7).trim(), secret);
  return false;
}

// ---------- guía ----------
export interface GuideInput {
  /** valor del par (informativo: a la transportadora se le declara un valor fijo, ver SKYDROPX_DECLARED_VALUE) */
  declaredValue: number;
  name: string;
  phone: string;
  email: string;
  document: string;
  department: string;
  city: string;
  postalCode: string;
  address: string;
  complement: string;
  notes: string;
  reference: string;
}

export interface Guide {
  shipmentId: string;
  /** vacío mientras la transportadora todavía no la entrega: se puede refrescar luego */
  tracking: string;
  labelUrl: string;
  cost: number;
  status: string;
  /** estado del recorrido que reporta la transportadora: created, picked_up, in_transit, last_mile, delivered… */
  trackingStatus: string;
  error: string;
}

const digits = (s: string) => s.replace(/\D/g, "");
const cut = (s: string, n: number) => s.replace(/\s+/g, " ").trim().slice(0, n);

/** Lee número de guía, etiqueta, costo y estado de la respuesta de un envío (formato JSON:API). */
function readShipment(raw: Json): Guide {
  const root = obj(raw.data);
  const attrs = obj(root.attributes);
  const included = Array.isArray(raw.included) ? raw.included.map(obj) : [];
  const pk = included.map((i) => obj(i.attributes)).find((a) => "label_url" in a || "tracking_number" in a) ?? {};
  const detail = obj(attrs.error_detail);
  return {
    shipmentId: str(root.id) || str(attrs.id),
    tracking: str(attrs.master_tracking_number) || str(pk.tracking_number),
    labelUrl: str(pk.label_url),
    cost: Math.round(num(attrs.total)),
    status: str(attrs.workflow_status),
    trackingStatus: str(pk.tracking_status).toLowerCase(),
    error: str(detail.error_message_detail) || str(detail.error_message) || str(detail.error_code),
  };
}

/** Cancela una guía en Skydropx (devuelve los créditos si la transportadora aún no la recogió). Lanza SkydropxError si no se puede. */
export async function cancelGuide(shipmentId: string, reason = "Se vuelve a generar la guía"): Promise<{ status: string }> {
  const { data } = await api("POST", `/api/v1/shipments/${encodeURIComponent(shipmentId)}/cancellations`, { reason, shipment_id: shipmentId }, "cancelando");
  if (data.success === false) throw new SkydropxError(str(data.error) || str(data.message) || "Skydropx no aceptó la cancelación.");
  console.log(`[skydropx] cancelación ${shipmentId}:`, JSON.stringify(data).slice(0, 400));
  return { status: str(data.status) };
}

export interface Recipient {
  email: string;
  name: string;
  phone: string;
  city: string;
}

/**
 * Una página del historial de envíos (de diez en diez, los hace Skydropx así): a quién se le envió y desde qué correo.
 * No cuenta los envíos cancelados ni los que fallaron. `next` = 0 cuando no hay más páginas.
 */
export async function listRecipients(page: number): Promise<{ recipients: Recipient[]; senders: string[]; shipments: number; next: number; total: number }> {
  const { data } = await api("GET", `/api/v1/shipments?page=${page}`, undefined, "leyendo envíos");
  const included = new Map((Array.isArray(data.included) ? data.included : []).map((x) => [str(obj(x).id), obj(obj(x).attributes)] as const));
  const rows = (Array.isArray(data.data) ? data.data : []).map(obj);
  const recipients: Recipient[] = [];
  const senders: string[] = [];
  for (const r of rows) {
    const side = (key: string) => included.get(str(obj(obj(obj(r.relationships)[key]).data).id)) ?? {};
    const from = str(side("address_from").email).trim().toLowerCase();
    if (from) senders.push(from);
    if (/cancel|fail|error/i.test(str(obj(r.attributes).workflow_status))) continue;
    const to = side("address_to");
    recipients.push({ email: str(to.email), name: str(to.name) || str(to.company), phone: str(to.phone), city: str(to.area_level2) });
  }
  const meta = obj(data.meta);
  return { recipients, senders, shipments: rows.length, next: num(meta.next_page), total: num(meta.total_count) };
}

export interface ShipmentRow extends Recipient {
  shipmentId: string;
  tracking: string;
  trackingStatus: string;
  /** fecha en que se hizo la guía (ms), 0 si Skydropx no la dice */
  createdAt: number;
  canceled: boolean;
}

/** Una página del historial de envíos con su guía y su recorrido, para enlazar los que se compraron directamente en Skydropx. */
export async function listShipments(page: number): Promise<{ rows: ShipmentRow[]; next: number }> {
  const { data } = await api("GET", `/api/v1/shipments?page=${page}`, undefined, "leyendo envíos");
  const included = new Map((Array.isArray(data.included) ? data.included : []).map((x) => [str(obj(x).id), obj(obj(x).attributes)] as const));
  const rows = (Array.isArray(data.data) ? data.data : []).map(obj).map((r): ShipmentRow => {
    const attrs = obj(r.attributes);
    const rel = obj(r.relationships);
    const to = included.get(str(obj(obj(rel.address_to).data).id)) ?? {};
    const linked = Object.values(rel).flatMap((v) => { const d = obj(v).data; return Array.isArray(d) ? d : [d]; }).map((d) => included.get(str(obj(d).id)) ?? {});
    const pk = linked.find((x) => "tracking_number" in x || "tracking_status" in x) ?? {};
    const trackingStatus = str(pk.tracking_status).toLowerCase();
    return {
      shipmentId: str(r.id) || str(attrs.id),
      tracking: str(attrs.master_tracking_number) || str(pk.tracking_number),
      trackingStatus,
      createdAt: Date.parse(str(attrs.created_at)) || 0,
      canceled: trackingStatus === "canceled" || /cancel|fail|error/i.test(str(attrs.workflow_status)),
      email: str(to.email), name: str(to.name) || str(to.company), phone: str(to.phone), city: str(to.area_level2),
    };
  });
  return { rows, next: num(obj(data.meta).next_page) };
}

/** Consulta el estado actual de un envío ya creado (para completar la guía si tardó). */
export async function getGuide(shipmentId: string): Promise<Guide> {
  const { data } = await api("GET", `/api/v1/shipments/${encodeURIComponent(shipmentId)}`);
  return readShipment(data);
}

/**
 * Cotiza solo con la transportadora configurada, elige la tarifa más barata, verifica que alcancen los créditos
 * y compra la guía. Espera unos segundos a que salgan el número y la etiqueta; si tardan, devuelve lo que haya.
 */
export async function createGuide(g: GuideInput): Promise<Guide> {
  const carrier = CARRIER_CODE();
  const from = await originTemplateId();
  const p = parcel();
  const area3 = cut(g.complement, 60) || g.city;
  // Colombia: la transportadora exige el valor declarado y la API lo pide como declared_amount (no está en su documentación),
  // así que se manda con los dos nombres: en la cotización, en el envío y en el paquete.
  // Siempre se declara un valor fijo (por defecto 10.000, cambiable con SKYDROPX_DECLARED_VALUE): así el flete no sube por el seguro.
  const declared = Math.round(num(process.env.SKYDROPX_DECLARED_VALUE) || 10_000);

  const quoteTo = (postal: string) =>
    api("POST", "/api/v1/quotations", {
      quotation: {
        address_from: { address_template_id: from },
        address_to: { country_code: "CO", postal_code: postal, area_level1: g.department, area_level2: g.city, area_level3: area3 },
        parcels: [{ length: Math.ceil(p.length), width: Math.ceil(p.width), height: Math.ceil(p.height), weight: p.weight, declared_value: declared, declared_amount: declared }],
        requested_carriers: [carrier],
      },
    }, "cotizando");

  // Skydropx no reconoce muchos códigos postales colombianos ("postal_code: no existe"), pero acepta 00000 y Interrapidísimo
  // reparte por ciudad: si rechaza el del cliente, se cotiza igual con 00000.
  const postal = digits(g.postalCode);
  let quote;
  try {
    quote = await quoteTo(postal);
  } catch (err) {
    if (postal === "00000" || !(err instanceof SkydropxError) || !/postal_code/.test(err.message)) throw err;
    console.warn(`[skydropx] código postal ${postal} no existe en Skydropx (${g.department}/${g.city}); se cotiza con 00000`);
    quote = await quoteTo("00000");
  }
  const quotationId = str(quote.data.id) || str(obj(quote.data.data).id);
  if (!quotationId) throw new SkydropxError("Skydropx no devolvió la cotización.");

  // Las tarifas llegan de forma asíncrona: se espera a is_completed (máx. ~25 s).
  let rates: Json[] = [];
  for (let i = 0; i < 12; i++) {
    const { data } = await api("GET", `/api/v1/quotations/${quotationId}`);
    rates = (Array.isArray(data.rates) ? data.rates : []).map(obj);
    if (data.is_completed === true) break;
    await sleep(2000);
  }
  const usable = rates
    .filter((r) => r.success !== false && str(r.provider_name).toLowerCase().includes(carrier.slice(0, 8)) && num(r.total) > 0)
    .sort((a, b) => num(a.total) - num(b.total));
  if (usable.length === 0) {
    const why = rates.flatMap((r) => (Array.isArray(r.error_messages) ? r.error_messages : [])).map((e) => str(obj(e).message) || str(e)).filter(Boolean)[0];
    throw new SkydropxError(`${CARRIER_LABEL} no cotizó este envío${why ? `: ${why}` : ". Revisa el código postal y la ciudad del cliente."}`);
  }
  const rate = usable[0];
  const price = num(rate.total);
  // Desglose de la tarifa elegida (para entender por qué cuesta lo que cuesta: peso, volumen, seguro por valor declarado…).
  console.log(`[skydropx] tarifa elegida: parcel=${p.length}x${p.width}x${p.height}cm ${p.weight}kg declarado=${declared}`, JSON.stringify(rate).slice(0, 1500));

  const credits = await getCredits().catch(() => null);
  if (credits && credits.balance < price) {
    throw new SkydropxError(`Créditos insuficientes en Skydropx: tienes ${Math.round(credits.balance).toLocaleString("es-CO")} y la guía cuesta ${Math.round(price).toLocaleString("es-CO")}. Recarga y vuelve a intentar.`);
  }

  const created = await api("POST", "/api/v1/shipments/", {
    shipment: {
      rate_id: str(rate.id),
      unique_shipment: true,
      printing_format: "standard",
      address_from: { address_template_id: from },
      address_to: {
        street1: cut(g.address, 100),
        name: cut(g.name, 30),
        company: cut(g.name, 60),
        phone: digits(g.phone).slice(-10),
        email: g.email,
        reference: cut(g.complement || g.reference, 40),
        further_information: cut(g.notes, 70),
        ...(g.document ? { tax_id_number: g.document } : {}),
      },
      declared_value: declared,
      declared_amount: declared,
      packages: [{
        package_number: 1,
        package_protected: false,
        declared_value: declared,
        declared_amount: declared,
        // Colombia exige tipo de empaque (código de GET /api/v1/shipments/packagings; 4G = caja) y descripción del contenido.
        package_type: (process.env.SKYDROPX_PACKAGE_TYPE ?? "").trim() || "4G",
        package_content: (process.env.SKYDROPX_PACKAGE_CONTENT ?? "").trim() || "Calzado deportivo",
      }],
    },
  }, "comprando");
  let guide = readShipment(created.data);
  if (!guide.shipmentId) throw new SkydropxError("Skydropx no devolvió el envío creado.");

  // La guía se genera en segundo plano: se consulta hasta que traiga número (máx. ~20 s).
  for (let i = 0; i < 10 && !(guide.tracking && guide.labelUrl) && !guide.error; i++) {
    await sleep(2000);
    guide = { ...(await getGuide(guide.shipmentId)), cost: guide.cost || price };
  }
  if (!guide.cost) guide.cost = Math.round(price);
  return guide;
}
