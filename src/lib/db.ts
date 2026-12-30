import "server-only";
import { mkdirSync } from "node:fs";
import { createClient, type Client } from "@libsql/client";

// Producción: define DATABASE_URL (y DATABASE_AUTH_TOKEN si es Turso).
// Desarrollo: sin variables, usa un archivo SQLite local en .data/.
const DEV_URL = "file:.data/revendedores.db";

/** Lee una variable de entorno quitando espacios, saltos de línea y comillas que a veces se pegan sin querer. */
function envValue(name: string): string {
  return (process.env[name] ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
}

function resolveUrl(): string {
  const url = envValue("DATABASE_URL");
  if (url) return url;
  return process.env.NODE_ENV === "production" ? "" : DEV_URL;
}

export function isDbConfigured(): boolean {
  return resolveUrl() !== "";
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL DEFAULT '',
    whatsapp TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    reset_at INTEGER NOT NULL
  )`,
  // Fotos de recepción/verificación de un pedido (ya reducidas en el navegador): se guardan aquí para no depender de otro servicio.
  `CREATE TABLE IF NOT EXISTS order_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    mime TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_order_photos ON order_photos(order_id)`,
  // Registro de los correos que se le mandaron al comprador de un pedido: qué aviso, cuándo y si el servicio de correo lo aceptó.
  `CREATE TABLE IF NOT EXISTS order_mails (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    recipient TEXT NOT NULL DEFAULT '',
    ok INTEGER NOT NULL DEFAULT 0,
    error TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_order_mails ON order_mails(order_id)`,
  // Fotos de la verificación de un par de inventario con compra confirmada (las toma el equipo y las ve el vendedor).
  `CREATE TABLE IF NOT EXISTS item_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    mime TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_item_photos ON item_photos(item_id)`,
  // Fotos reales de un par usado, subidas por su vendedor (ya reducidas en el navegador). Se muestran en la web solo cuando el dueño aprueba el par.
  `CREATE TABLE IF NOT EXISTS used_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    mime TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_used_photos ON used_photos(item_id)`,
  // Modelos que el dueño crea desde el panel con una foto (los demás vienen del archivo del catálogo). Ver src/lib/catalog-models.ts.
  `CREATE TABLE IF NOT EXISTS catalog_models (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    brand TEXT NOT NULL,
    name TEXT NOT NULL,
    colorway TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'sneakers',
    subcategory TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  // Fotos de esos modelos, ya preparadas (sin fondo, tamaño común) y su miniatura. draft = 1: subida pero todavía sin modelo (se borra a los días).
  `CREATE TABLE IF NOT EXISTS catalog_photos (
    name TEXT PRIMARY KEY,
    data BLOB NOT NULL,
    thumb BLOB NOT NULL,
    draft INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  )`,
  // Foto que sube el revendedor como prueba de que dejó (o envió) un par con compra confirmada. Una por par; ya reducida en el navegador.
  `CREATE TABLE IF NOT EXISTS item_proofs (
    item_id INTEGER PRIMARY KEY,
    mime TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    brand TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    colorway TEXT NOT NULL DEFAULT '',
    sku TEXT NOT NULL DEFAULT '',
    size TEXT NOT NULL DEFAULT '',
    condition TEXT NOT NULL DEFAULT 'nuevo',
    cost INTEGER NOT NULL DEFAULT 0,
    extra_cost INTEGER NOT NULL DEFAULT 0,
    expected_price INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'stock',
    purchase_date TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    catalog_slug TEXT NOT NULL DEFAULT '',
    sold_price INTEGER,
    sold_date TEXT,
    sold_channel TEXT NOT NULL DEFAULT '',
    sale_fees INTEGER NOT NULL DEFAULT 0,
    buyer TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_items_user_status ON items(user_id, status)`,
  `CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    whatsapp TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    party_type TEXT NOT NULL,
    party_id INTEGER NOT NULL,
    concept TEXT NOT NULL,
    amount INTEGER NOT NULL,
    due_date TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pendiente',
    paid_date TEXT NOT NULL DEFAULT '',
    method TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, due_date)`,
  `CREATE TABLE IF NOT EXISTS email_templates (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    builtin INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS email_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    to_email TEXT NOT NULL,
    to_name TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    template TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    error TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_email_log_created ON email_log(created_at)`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'info',
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    href TEXT NOT NULL DEFAULT '',
    read_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read_at, created_at)`,
  `CREATE TABLE IF NOT EXISTS market_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    model TEXT NOT NULL,
    size TEXT NOT NULL DEFAULT '',
    buy_price INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pendiente',
    verdict TEXT NOT NULL DEFAULT '',
    answer TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    answered_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_market_questions ON market_questions(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id)`,
  `CREATE TABLE IF NOT EXISTS offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    item_name TEXT NOT NULL,
    size TEXT NOT NULL DEFAULT '',
    amount INTEGER NOT NULL,
    valid_until TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pendiente',
    counter_amount INTEGER NOT NULL DEFAULT 0,
    response_note TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    responded_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_offers_user ON offers(user_id, status, created_at)`,
  `CREATE TABLE IF NOT EXISTS waitlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    code TEXT NOT NULL UNIQUE,
    welcomed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS auctions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    starts_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    published INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS auction_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    auction_id INTEGER NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL,
    brand TEXT NOT NULL DEFAULT '',
    size TEXT NOT NULL DEFAULT '',
    condition TEXT NOT NULL DEFAULT 'nuevo',
    description TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL DEFAULT '',
    start_price INTEGER NOT NULL,
    min_increment INTEGER NOT NULL DEFAULT 20000,
    current_bid INTEGER NOT NULL DEFAULT 0,
    bid_count INTEGER NOT NULL DEFAULT 0,
    leader_id INTEGER,
    ends_at INTEGER NOT NULL,
    winner_notified INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_auction_items ON auction_items(auction_id, position)`,
  `CREATE TABLE IF NOT EXISTS auction_bids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    bidder_id INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_auction_bids ON auction_bids(item_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS catalog_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference TEXT NOT NULL UNIQUE,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    brand TEXT NOT NULL DEFAULT '',
    size TEXT NOT NULL DEFAULT '',
    condition TEXT NOT NULL DEFAULT 'nuevo',
    image TEXT NOT NULL DEFAULT '',
    amount INTEGER NOT NULL,
    buyer_name TEXT NOT NULL,
    buyer_email TEXT NOT NULL,
    buyer_phone TEXT NOT NULL,
    buyer_city TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pendiente',
    wompi_id TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT '',
    emailed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    paid_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_catalog_orders ON catalog_orders(status, created_at)`,
  `CREATE TABLE IF NOT EXISTS trivia_games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    starts_at INTEGER NOT NULL,
    seconds INTEGER NOT NULL DEFAULT 15,
    gap INTEGER NOT NULL DEFAULT 6,
    prize INTEGER NOT NULL DEFAULT 10000,
    max_winners INTEGER NOT NULL DEFAULT 10,
    min_correct INTEGER NOT NULL DEFAULT 0,
    published INTEGER NOT NULL DEFAULT 0,
    finalized INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS trivia_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    text TEXT NOT NULL,
    options TEXT NOT NULL,
    correct INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_trivia_questions ON trivia_questions(game_id, position)`,
  `CREATE TABLE IF NOT EXISTS trivia_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    waitlist_id INTEGER NOT NULL,
    choice INTEGER NOT NULL,
    correct INTEGER NOT NULL,
    ms INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE(question_id, waitlist_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_trivia_answers ON trivia_answers(game_id, waitlist_id)`,
  // Invitados de la trivia (juegan sin pase ni registro; los reconoce una cookie). En trivia_answers y credit_codes
  // su clave va en waitlist_id como −id. waitlist_id de aquí = inscrito al que quedó unido cuando dejó su correo.
  `CREATE TABLE IF NOT EXISTS trivia_guests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    waitlist_id INTEGER,
    created_at INTEGER NOT NULL
  )`,
  // Nombre con el que juega cada quien (lo escribe antes de empezar). player_key = su clave de jugador (pase o invitado).
  `CREATE TABLE IF NOT EXISTS trivia_names (
    player_key INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_trivia_start ON trivia_games(starts_at)`,
  `CREATE TABLE IF NOT EXISTS devices (
    token TEXT PRIMARY KEY,
    platform TEXT NOT NULL DEFAULT 'android',
    user_id INTEGER,
    waitlist_id INTEGER,
    created_at INTEGER NOT NULL,
    last_seen INTEGER NOT NULL
  )`,
  // Navegadores de revendedores que activaron los avisos del navegador (Web Push). Un navegador = un "endpoint".
  `CREATE TABLE IF NOT EXISTS web_push_subs (
    endpoint TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_web_push_user ON web_push_subs(user_id)`,
  `CREATE TABLE IF NOT EXISTS credit_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    amount INTEGER NOT NULL,
    waitlist_id INTEGER NOT NULL,
    game_id INTEGER NOT NULL DEFAULT 0,
    reserved_ref TEXT NOT NULL DEFAULT '',
    reserved_at INTEGER,
    used_ref TEXT NOT NULL DEFAULT '',
    used_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS bidder_sessions (
    token_hash TEXT PRIMARY KEY,
    waitlist_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  // Cuentas de compradores (distintas de las de revendedores).
  `CREATE TABLE IF NOT EXISTS buyers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL DEFAULT '',
    google_sub TEXT NOT NULL DEFAULT '',
    verified INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    last_login INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS buyer_sessions (
    token_hash TEXT PRIMARY KEY,
    buyer_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_buyer_sessions ON buyer_sessions(buyer_id)`,
  `CREATE TABLE IF NOT EXISTS buyer_tokens (
    token_hash TEXT PRIMARY KEY,
    buyer_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS buyer_favorites (
    buyer_id INTEGER NOT NULL,
    slug TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (buyer_id, slug)
  )`,
  `CREATE TABLE IF NOT EXISTS buyer_collection (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    buyer_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    brand TEXT NOT NULL DEFAULT '',
    size TEXT NOT NULL DEFAULT '',
    paid INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_buyer_collection ON buyer_collection(buyer_id)`,
  `CREATE TABLE IF NOT EXISTS buyer_offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    buyer_id INTEGER NOT NULL,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    brand TEXT NOT NULL DEFAULT '',
    size TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL DEFAULT '',
    list_price INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pendiente',
    counter_amount INTEGER NOT NULL DEFAULT 0,
    response_note TEXT NOT NULL DEFAULT '',
    agreed_amount INTEGER NOT NULL DEFAULT 0,
    order_ref TEXT NOT NULL DEFAULT '',
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    responded_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_buyer_offers ON buyer_offers(buyer_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_buyer_offers_status ON buyer_offers(status, created_at)`,
  `CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    rating INTEGER NOT NULL,
    text TEXT NOT NULL,
    product TEXT NOT NULL DEFAULT '',
    photo TEXT NOT NULL DEFAULT '',
    photo_type TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status, created_at)`,
  // Catálogo en vivo: pares del stock de los revendedores que se publican al pulsar "Actualizar catálogo" (se suman al catálogo del archivo).
  `CREATE TABLE IF NOT EXISTS live_listings (
    id TEXT PRIMARY KEY,
    seller_id INTEGER NOT NULL,
    payload TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // Ajustes hechos a mano desde el admin sobre un par del catálogo (precio, precio anterior y si se oculta); mandan sobre el archivo y sobre el stock del revendedor.
  `CREATE TABLE IF NOT EXISTS catalog_overrides (
    sku TEXT PRIMARY KEY,
    price INTEGER NOT NULL,
    price_before INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,
  // Precio de Black Friday que cada revendedor pone a sus pares (por SKU). Solo se aplica mientras corre una campaña con precios (ver siteConfig.campaigns).
  `CREATE TABLE IF NOT EXISTS bf_prices (
    sku TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    price INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // Variantes que el admin agrega a una silueta desde la página del producto (otras tallas a otro precio). Se suman al catálogo y la sincronización no las toca.
  `CREATE TABLE IF NOT EXISTS catalog_extras (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  // Contactos para email marketing (importados de formularios y bases antiguas). unsubscribed = 1: pidió no recibir más correos y no sale en las exportaciones.
  `CREATE TABLE IF NOT EXISTS marketing_contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT '',
    unsubscribed INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  // Registro de a quién se le envió cada campaña de marketing (evita repetir envíos). status: enviando | enviado | fallido.
  `CREATE TABLE IF NOT EXISTS marketing_sends (
    campaign TEXT NOT NULL,
    contact_id INTEGER NOT NULL,
    status TEXT NOT NULL,
    error TEXT NOT NULL DEFAULT '',
    run TEXT NOT NULL DEFAULT '',
    sent_at INTEGER NOT NULL,
    PRIMARY KEY (campaign, contact_id)
  )`,
  // Siluetas que el admin fija (pinned = 1) o saca (pinned = 0) de la sección Destacados; por groupSlug.
  `CREATE TABLE IF NOT EXISTS catalog_featured (
    slug TEXT PRIMARY KEY,
    pinned INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // SKU del catálogo del archivo que se ocultan porque el revendedor ya no los tiene en stock.
  `CREATE TABLE IF NOT EXISTS catalog_hidden (
    sku TEXT PRIMARY KEY,
    reason TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  )`,
  // Cuándo llegó cada par a la web: el día en que una publicación del stock de un revendedor salió por primera vez (id LIVE-…) o en que
  // un par del archivo volvió a estar disponible (su SKU). Es la fecha del "Calendario de llegadas"; no se borra al actualizar el catálogo.
  `CREATE TABLE IF NOT EXISTS catalog_arrivals (
    id TEXT PRIMARY KEY,
    arrived_at INTEGER NOT NULL
  )`,
  // Pares del catálogo del archivo que su revendedor borró de su inventario: no se le vuelven a cargar solos y la web deja de mostrarlos.
  `CREATE TABLE IF NOT EXISTS removed_pairs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    slug TEXT NOT NULL,
    size TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_removed_pairs_user ON removed_pairs(user_id)`,
  `CREATE TABLE IF NOT EXISTS catalog_sync (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    updated_at INTEGER NOT NULL,
    live INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    pending INTEGER NOT NULL DEFAULT 0
  )`,
  // Datos de pago de cada revendedor: a dónde le consignamos lo que vendió. Solo los ve él y el equipo.
  `CREATE TABLE IF NOT EXISTS seller_payout_info (
    user_id INTEGER PRIMARY KEY,
    method TEXT NOT NULL,
    bank TEXT NOT NULL DEFAULT '',
    account_type TEXT NOT NULL DEFAULT '',
    account_number TEXT NOT NULL,
    holder TEXT NOT NULL,
    document TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // Bot de WhatsApp. phone = número con código de país y solo dígitos (57311…). opt_out = 1: pidió no recibir más mensajes.
  // human_until: mientras no pase esa hora el bot no contesta (una persona atiende). state/state_data: en qué paso va del flujo de publicar.
  `CREATE TABLE IF NOT EXISTS wa_contacts (
    phone TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    last_in_at INTEGER NOT NULL DEFAULT 0,
    last_out_at INTEGER NOT NULL DEFAULT 0,
    opt_out INTEGER NOT NULL DEFAULT 0,
    human_until INTEGER NOT NULL DEFAULT 0,
    needs_human INTEGER NOT NULL DEFAULT 0,
    handoff_note TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '',
    state_data TEXT NOT NULL DEFAULT '',
    misses INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS wa_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL,
    dir TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    body TEXT NOT NULL DEFAULT '',
    media_id TEXT NOT NULL DEFAULT '',
    wa_id TEXT UNIQUE,
    sender TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_wa_messages_phone ON wa_messages(phone, created_at)`,
  // A quién se le escribió primero en cada campaña de reactivación (evita repetir). status: enviando | enviado | fallido.
  `CREATE TABLE IF NOT EXISTS wa_broadcasts (
    campaign TEXT NOT NULL,
    phone TEXT NOT NULL,
    status TEXT NOT NULL,
    error TEXT NOT NULL DEFAULT '',
    sent_at INTEGER NOT NULL,
    PRIMARY KEY (campaign, phone)
  )`,
  // Ajustes sueltos del panel (clave → valor). Hoy: el enlace de la hoja de ventas.
  // Confirmación semanal del inventario: enlace propio de cada revendedor, cuándo dijo que sus pares siguen disponibles y qué semanas se le preguntó.
  `CREATE TABLE IF NOT EXISTS stock_checks (
    user_id INTEGER PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    confirmed_at INTEGER NOT NULL DEFAULT 0,
    confirmed_by TEXT NOT NULL DEFAULT '',
    asked_week TEXT NOT NULL DEFAULT '',
    reminded_week TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  // Parte diario de Jarvis (uno por día). mensajes = lista JSON de los textos que se le mandan al dueño por WhatsApp.
  `CREATE TABLE IF NOT EXISTS jarvis_partes (
    fecha TEXT PRIMARY KEY,
    mensajes TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
];

// Columnas agregadas después de la primera versión de cada tabla.
const ADDED_COLUMNS: Record<string, [string, string][]> = {
  // Tallas que el admin dejó a mano para un par (lista JSON; NULL = las del archivo / del stock del revendedor).
  catalog_overrides: [["sizes", "TEXT"]],
  catalog_hidden: [
    // Tallas que se ocultan de ese par (lista JSON); "" = se oculta el par completo.
    ["sizes", "TEXT NOT NULL DEFAULT ''"],
    // Revendedor dueño del par (0 = fila anterior a este dato).
    ["seller_id", "INTEGER NOT NULL DEFAULT 0"],
  ],
  // Código secreto de cada contacto para su enlace personal de baja ("" = todavía no se le generó).
  marketing_contacts: [["token", "TEXT NOT NULL DEFAULT ''"]],
  reviews: [
    ["vip", "INTEGER NOT NULL DEFAULT 0"],
    // Referencia del pedido pagado que originó la reseña ("" = reseña abierta, sin pedido).
    ["order_ref", "TEXT NOT NULL DEFAULT ''"],
  ],
  waitlist: [
    ["announced", "INTEGER NOT NULL DEFAULT 0"],
    ["trivia_announced", "INTEGER NOT NULL DEFAULT 0"],
    // Id de la subasta cuyo recordatorio de cierre ya recibió (0 = ninguno).
    ["auction_reminded", "INTEGER NOT NULL DEFAULT 0"],
    // 1 = el dueño le quitó el derecho a pujar (pujas falsas).
    ["bid_blocked", "INTEGER NOT NULL DEFAULT 0"],
    // Id de la trivia automática cuyos correos de aviso ya quedaron programados para esta persona (0 = ninguna).
    ["trivia_reminded", "INTEGER NOT NULL DEFAULT 0"],
    // 1 = pidió no recibir más correos de avisos (su enlace de baja usa mail_token).
    ["mail_off", "INTEGER NOT NULL DEFAULT 0"],
    ["mail_token", "TEXT NOT NULL DEFAULT ''"],
  ],
  trivia_questions: [["bank_key", "TEXT NOT NULL DEFAULT ''"]],
  // Celulares de la app: comprador con cuenta al que pertenece el aviso (0/NULL = ninguno). Y trivia cuyo aviso push ya salió.
  devices: [["buyer_id", "INTEGER"]],
  trivia_games: [
    ["push_sent", "INTEGER NOT NULL DEFAULT 0"],
    // Crédito para quien acierta todas (0 = el mismo premio de los demás ganadores).
    ["perfect_prize", "INTEGER NOT NULL DEFAULT 0"],
    // 1 = la creó sola la trivia semanal: es la única a la que se le programan los correos de aviso.
    ["auto", "INTEGER NOT NULL DEFAULT 0"],
    // Cuántos se pueden llevar el bono por acertar todas (0 = todos los que acierten todas; 1 = solo el más rápido).
    ["perfect_cap", "INTEGER NOT NULL DEFAULT 0"],
  ],
  // Encargos: 'usa' = foto tomada en el punto de verificación de Estados Unidos; '' = foto de recepción en Colombia.
  order_photos: [["stage", "TEXT NOT NULL DEFAULT ''"]],
  catalog_orders: [
    ["credit_code", "TEXT NOT NULL DEFAULT ''"],
    ["discount", "INTEGER NOT NULL DEFAULT 0"],
    ["fee", "INTEGER NOT NULL DEFAULT 0"],
    // Costo de envío cobrado en el checkout (incluido en amount) y cómo recibe el comprador: '' = envío, 'recogida' = en el punto de verificación.
    ["ship_fee", "INTEGER NOT NULL DEFAULT 0"],
    // Aumento de campaña (Black Friday) incluido en amount: cubre el envío gratis y es de la casa, no del revendedor dueño del par.
    ["bf_markup", "INTEGER NOT NULL DEFAULT 0"],
    ["delivery", "TEXT NOT NULL DEFAULT ''"],
    ["ship_department", "TEXT NOT NULL DEFAULT ''"],
    ["ship_address", "TEXT NOT NULL DEFAULT ''"],
    ["ship_complement", "TEXT NOT NULL DEFAULT ''"],
    ["ship_document", "TEXT NOT NULL DEFAULT ''"],
    ["ship_notes", "TEXT NOT NULL DEFAULT ''"],
    // Seguimiento del envío. fulfillment '' = pedido anterior al seguimiento; al pagarse pasa a 'por_preparar'.
    ["fulfillment", "TEXT NOT NULL DEFAULT ''"],
    ["carrier", "TEXT NOT NULL DEFAULT ''"],
    ["tracking", "TEXT NOT NULL DEFAULT ''"],
    ["ship_note", "TEXT NOT NULL DEFAULT ''"],
    ["shipped_at", "INTEGER"],
    ["delivered_at", "INTEGER"],
    // Guía comprada en Skydropx: id del envío, etiqueta PDF, costo en créditos y código postal usado.
    ["sky_shipment_id", "TEXT NOT NULL DEFAULT ''"],
    ["label_url", "TEXT NOT NULL DEFAULT ''"],
    ["ship_cost", "INTEGER NOT NULL DEFAULT 0"],
    ["ship_postal", "TEXT NOT NULL DEFAULT ''"],
    // Último estado del recorrido que reportó la transportadora (Skydropx) y cuándo se consultó.
    ["sky_status", "TEXT NOT NULL DEFAULT ''"],
    ["tracked_at", "INTEGER"],
    // Verificación del par al recibirlo: puntos marcados (claves separadas por coma), quién, cuándo y nota interna.
    ["verif_checks", "TEXT NOT NULL DEFAULT ''"],
    ["verif_by", "TEXT NOT NULL DEFAULT ''"],
    ["verif_at", "INTEGER"],
    ["verif_note", "TEXT NOT NULL DEFAULT ''"],
    // Lo que ve el revendedor dueño del par: conclusión ('' | ok | detalle | no_autentico) y un mensaje del equipo. Aparte de la nota interna.
    ["verif_result", "TEXT NOT NULL DEFAULT ''"],
    ["verif_seller_note", "TEXT NOT NULL DEFAULT ''"],
    // Revendedor dueño del par (NULL = todavía no se averiguó, 0 = par de la casa), lo que recibe y el estado de su pago
    // ('' = pendiente, 'en_proceso', 'pagado') con las fechas en que cambió.
    ["seller_id", "INTEGER"],
    ["payout_amount", "INTEGER NOT NULL DEFAULT 0"],
    ["payout_status", "TEXT NOT NULL DEFAULT ''"],
    ["payout_started_at", "INTEGER"],
    ["payout_paid_at", "INTEGER"],
    // Cuándo el equipo le confirmó el pedido al revendedor (le dijo dónde dejar el par). NULL = todavía no.
    ["seller_confirmed_at", "INTEGER"],
    // Cuándo el revendedor avisó desde su panel que ya dejó el par en el punto de verificación. NULL = todavía no.
    ["seller_dropped_at", "INTEGER"],
    // De dónde llegó el comprador ("fuente|campaña|pieza", por las etiquetas utm_* del enlace con el que entró). '' = no se sabe.
    ["source", "TEXT NOT NULL DEFAULT ''"],
    // Hoja de ventas del dueño: de quién es el par ('' = no se preguntó, 'casa', 'vendedor') y, si es de un vendedor que se escribió a mano, sus datos y lo que se le consigna.
    ["owner_kind", "TEXT NOT NULL DEFAULT ''"],
    ["owner_name", "TEXT NOT NULL DEFAULT ''"],
    ["owner_phone", "TEXT NOT NULL DEFAULT ''"],
    ["owner_document", "TEXT NOT NULL DEFAULT ''"],
    ["owner_payout", "INTEGER NOT NULL DEFAULT 0"],
    // Encargos: paso del encargo ('' = no es encargo; ver encargo-shared), abono recibido al crearlo, cuándo y cómo se pagó el
    // restante (NULL = falta) y las fechas de cada paso en JSON.
    ["enc_step", "TEXT NOT NULL DEFAULT ''"],
    ["enc_deposit", "INTEGER NOT NULL DEFAULT 0"],
    ["enc_balance_at", "INTEGER"],
    ["enc_balance_method", "TEXT NOT NULL DEFAULT ''"],
    ["enc_dates", "TEXT NOT NULL DEFAULT ''"],
    // Cuándo se mandó la venta a la hoja de ventas. NULL = falta mandarla (o cambió algo y hay que volver a mandarla).
    ["sheet_sent_at", "INTEGER"],
  ],
  users: [
    ["email", "TEXT NOT NULL DEFAULT ''"],
    ["role", "TEXT NOT NULL DEFAULT 'revendedor'"],
    ["suspended", "INTEGER NOT NULL DEFAULT 0"],
    ["last_login", "INTEGER"],
  ],
  email_templates: [["tpl_version", "INTEGER NOT NULL DEFAULT 0"]],
  items: [
    ["kind", "TEXT NOT NULL DEFAULT 'tenis'"],
    // Compra confirmada por el dueño: precio pactado y cuándo (NULL = sin confirmar).
    ["purchase_price", "INTEGER NOT NULL DEFAULT 0"],
    // Lo que se le paga al vendedor: precio de compra menos la comisión (0 = confirmada antes del cálculo: el precio ya era neto).
    ["purchase_payout", "INTEGER NOT NULL DEFAULT 0"],
    ["purchase_confirmed_at", "INTEGER"],
    // El revendedor avisó que ya dejó (o envió) el par: cuándo, cómo ('dropoff' | 'envio') y la guía si la tiene. NULL = todavía no.
    ["purchase_dropped_at", "INTEGER"],
    ["purchase_delivery", "TEXT NOT NULL DEFAULT ''"],
    ["purchase_tracking", "TEXT NOT NULL DEFAULT ''"],
    // El equipo recibió el par, y cuándo se le consignó al revendedor. NULL = todavía no.
    ["purchase_received_at", "INTEGER"],
    ["purchase_paid_at", "INTEGER"],
    // Verificación del par por el equipo (lo que ve el vendedor): puntos, conclusión, mensaje, quién y cuándo.
    ["verif_checks", "TEXT NOT NULL DEFAULT ''"],
    ["verif_result", "TEXT NOT NULL DEFAULT ''"],
    ["verif_seller_note", "TEXT NOT NULL DEFAULT ''"],
    ["verif_by", "TEXT NOT NULL DEFAULT ''"],
    ["verif_at", "INTEGER"],
    // Pares usados que sube el revendedor: no salen en la web hasta que el dueño revisa las fotos. 'pendiente' | 'aprobado' | 'rechazado' (los demás pares quedan 'aprobado').
    ["review_status", "TEXT NOT NULL DEFAULT 'aprobado'"],
    // 1 = el dueño confirmó a mano el modelo del catálogo de este par (en "Por completar"): su decisión manda sobre el nombre que escribió el revendedor.
    ["link_confirmed", "INTEGER NOT NULL DEFAULT 0"],
    ["review_note", "TEXT NOT NULL DEFAULT ''"],
    ["reviewed_at", "INTEGER"],
    // Cuándo el revendedor dijo, al confirmar su inventario, que ya no tiene este par (queda reservado: sale de la web sin borrarse).
    ["gone_at", "INTEGER"],
  ],
  // Black Friday: el precio que pone el revendedor queda "pendiente" hasta que el dueño lo aprueba (solo los aprobados salen en la página).
  bf_prices: [
    ["status", "TEXT NOT NULL DEFAULT 'pendiente'"],
    ["note", "TEXT NOT NULL DEFAULT ''"],
  ],
  buyer_offers: [
    ["pay_hours", "INTEGER NOT NULL DEFAULT 24"],
    ["priority", "INTEGER NOT NULL DEFAULT 0"],
    ["league", "TEXT NOT NULL DEFAULT ''"],
  ],
};

type Cache = { ready?: Promise<Client>; read?: Client };
const g = globalThis as unknown as { __rvDb?: Cache };
const cache: Cache = (g.__rvDb ??= {});

/**
 * Conexión de solo lectura para las páginas públicas: no prepara el esquema. getDb() corre unas 60 consultas de preparación
 * en cada arranque del servidor, y contra una base remota eso son segundos antes de poder mostrar el catálogo.
 */
export function getReadDb(): Client {
  if (cache.read) return cache.read;
  const url = resolveUrl();
  if (!url) throw new Error("DATABASE_URL no esta configurada.");
  if (url.startsWith("file:")) mkdirSync(".data", { recursive: true });
  cache.read = createClient({ url, authToken: envValue("DATABASE_AUTH_TOKEN") || undefined });
  return cache.read;
}

export async function getDb(): Promise<Client> {
  if (cache.ready) return cache.ready;
  const url = resolveUrl();
  if (!url) throw new Error("DATABASE_URL no esta configurada.");
  const ready = (async () => {
    if (url.startsWith("file:")) mkdirSync(".data", { recursive: true });
    const client = createClient({
      url,
      authToken: envValue("DATABASE_AUTH_TOKEN") || undefined,
    });
    await client.batch(SCHEMA, "write");
    for (const [table, cols] of Object.entries(ADDED_COLUMNS)) {
      const info = await client.execute(`PRAGMA table_info(${table})`);
      const have = new Set(info.rows.map((r) => String(r.name)));
      for (const [col, def] of cols) {
        if (!have.has(col)) await client.execute(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
      }
    }
    return client;
  })();
  cache.ready = ready;
  ready.catch(() => {
    cache.ready = undefined;
  });
  return ready;
}
