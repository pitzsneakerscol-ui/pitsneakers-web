"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { rateLimitHit, requireAdmin } from "@/lib/auth";
import { createOrder, getOrderById, markEmailed, markManualPaid, startEncargo, saveOrderOwner, saveVerification, updateFulfillment } from "@/lib/catalog-orders";
import { syncSalesSheet } from "@/lib/sales-sheet";
import { addOrderContact } from "@/lib/order-contacts";
import { getAllProducts } from "@/lib/products";
import { isEmail } from "@/lib/reseller-shared";
import { parseShipping } from "@/lib/shipping-shared";
import { CARRIERS, DIRECT_CARRIER } from "@/lib/fulfillment-shared";
import { VERIF_CHECKS } from "@/lib/verification-shared";
import { buyerDeliveredEmail, buyerEncargoEmail, buyerOnTheWayEmail, buyerPaidEmail, buyerReceivedEmail, buyerShippedEmail, buyerVerifiedEmail } from "@/lib/order-emails";
import { isEmailConfigured } from "@/lib/email";
import { sendOrderEmail, type OrderMailKind } from "@/lib/order-mail-log";
import { OFF_CATALOG_ID, isMessageType, isSaleChannel, type SaleState } from "@/lib/sale-shared";
import { MODEL_PHOTO, keepDraftPhoto } from "@/lib/catalog-models";
import { after } from "next/server";
import { pushEncargoStep, pushOrderStep, type OrderPushStep } from "@/lib/push-events";
import { manualSource } from "@/lib/attribution-shared";

const clean = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Crea el pedido de una venta cerrada por WhatsApp o Instagram. El par sale del catálogo (con su foto) o se escribe a mano con
 * una foto propia cuando no está en la página. Queda ya pagado, en el paso que se elija, con o sin revendedor, y desde ahí sigue
 * el mismo proceso de los pedidos de la web (verificación, fotos, despacho, entrega). Si hay correo, el cliente recibe el aviso.
 */
export async function registerSale(_prev: SaleState, fd: FormData): Promise<SaleState> {
  const admin = await requireAdmin();

  const channel = clean(fd, "channel", 20);
  if (!isSaleChannel(channel)) return { error: "Elige si la venta fue por WhatsApp o por Instagram." };

  // El par: uno del catálogo (con su foto) o uno que no está en la página (marca, nombre y foto propia).
  const offCatalog = clean(fd, "mode", 10) === "nuevo";
  const photo = clean(fd, "photo", 60);
  let pair: { productId: string; productName: string; brand: string; condition: "nuevo" | "usado"; image: string; listPrice: number };
  if (offCatalog) {
    const brand = clean(fd, "brand", 60);
    const productName = clean(fd, "pname", 120);
    if (!brand) return { error: "Escribe la marca del par." };
    if (productName.length < 3) return { error: "Escribe el nombre del par." };
    if (!MODEL_PHOTO.test(photo)) return { error: "Sube la foto del par." };
    pair = { productId: `${OFF_CATALOG_ID}-${photo.slice(2, photo.indexOf("."))}`, productName, brand, condition: clean(fd, "condition", 10) === "usado" ? "usado" : "nuevo", image: `/products/${photo}`, listPrice: 0 };
  } else {
    const p = (await getAllProducts()).find((x) => x.id === clean(fd, "productId", 80));
    if (!p) return { error: "Elige el par de la lista." };
    pair = { productId: p.id, productName: p.name, brand: p.brand, condition: p.condition, image: p.images[0] ?? "", listPrice: p.price };
  }

  const size = clean(fd, "size", 30);
  // La talla se escribe libre: la que compró el cliente puede no ser una de las publicadas en el catálogo.
  if (!size) return { error: "Escribe la talla del par." };

  // Precio de la venta: el acordado con el cliente. Vacío en un par del catálogo = el de la página.
  const typedPrice = Number(clean(fd, "price", 20).replace(/\D/g, ""));
  const amount = typedPrice || pair.listPrice;
  if (!(amount >= 10_000 && amount <= 100_000_000)) return { error: "Escribe el precio de la venta en pesos (sin puntos), por ejemplo 750000." };

  // Encargo: el par se pide con un abono y tiene su propio recorrido; siempre arranca en "encargo confirmado".
  const encargo = clean(fd, "encargo", 2) === "1";
  const deposit = Number(clean(fd, "deposit", 20).replace(/\D/g, ""));
  if (encargo && !(deposit > 0 && deposit <= amount)) return { error: "Escribe cuánto abonó el cliente (en pesos, sin puntos). No puede ser más que el precio del par." };

  const name = clean(fd, "name", 80);
  const email = clean(fd, "email", 120).toLowerCase();
  if (name.length < 2) return { error: "Escribe el nombre del cliente." };
  // El correo es opcional: sin él el pedido se crea igual y el seguimiento se le pasa por el chat.
  if (email && !isEmail(email)) return { error: "Ese correo no es válido. Corrígelo o déjalo vacío." };
  if (email && !isEmailConfigured()) return { error: "El correo no está configurado (RESEND_API_KEY y EMAIL_FROM en Vercel): deja el correo vacío para crear el pedido sin aviso." };

  const type = encargo ? "confirmada" : clean(fd, "type", 20);
  if (!isMessageType(type)) return { error: "Elige el tipo de mensaje." };

  // Datos de envío (opcionales): con ellos el pedido queda listo para comprar la guía de Skydropx desde la lista.
  const phone = clean(fd, "phone", 20).replace(/\D/g, "").replace(/^57(?=\d{10}$)/, "");
  if (phone && !/^3\d{9}$/.test(phone)) return { error: "El celular debe tener 10 dígitos (empieza por 3) o déjalo vacío." };
  // Con departamento o dirección es un envío y se valida completo. Solo ciudad o cédula (sin dirección) se guardan tal cual: son para la hoja de ventas.
  const hasShip = ["department", "address"].some((k) => clean(fd, k, 120));
  const looseCity = clean(fd, "city", 60);
  const looseDocument = clean(fd, "document", 14).replace(/\D/g, "");
  if (!hasShip && looseDocument && !/^\d{5,12}$/.test(looseDocument)) return { error: "La cédula debe tener entre 5 y 12 números, o déjala vacía." };
  const ship = hasShip ? parseShipping(fd) : null;
  if (ship && "error" in ship) return { error: ship.error };
  if (ship && !phone) return { error: "Para dejar listo el envío escribe también el celular de quien recibe: la transportadora lo exige." };

  // Hoja de ventas: de quién es el par. "casa" = propio; "vendedor" = se escriben sus datos y lo que se le consigna; "revendedor" = el que lo publicó en la página (sus datos ya están en el panel).
  const ownerChoice = clean(fd, "seller", 12);
  if (!["casa", "vendedor", "revendedor"].includes(ownerChoice)) return { error: "Elige de quién es el par: de la casa o de un vendedor. Es para la hoja de ventas." };
  if (encargo && ownerChoice === "revendedor") return { error: "En un encargo elige si el par es de la casa o escribe los datos de quien lo consigue." };
  if (ownerChoice === "revendedor" && offCatalog) return { error: "Ese par no está en la página: elige si es de la casa o escribe los datos del vendedor." };
  const ownerName = clean(fd, "ownerName", 80);
  const ownerPhone = clean(fd, "ownerPhone", 20).replace(/\D/g, "").replace(/^57(?=\d{10}$)/, "");
  const ownerDocument = clean(fd, "ownerDocument", 14).replace(/\D/g, "");
  const ownerPayout = Number(clean(fd, "ownerPayout", 20).replace(/\D/g, ""));
  if (ownerChoice === "vendedor") {
    if (ownerName.length < 3) return { error: "Escribe el nombre completo del vendedor dueño del par." };
    if (ownerPhone && !/^3\d{9}$/.test(ownerPhone)) return { error: "El celular del vendedor debe tener 10 números (empieza por 3) o déjalo vacío." };
    if (ownerDocument && !/^\d{5,12}$/.test(ownerDocument)) return { error: "La cédula del vendedor debe tener entre 5 y 12 números, o déjala vacía." };
    if (!(ownerPayout > 0 && ownerPayout <= amount)) return { error: "Escribe cuánto se le consigna al vendedor (en pesos, sin puntos). No puede ser más que el precio de la venta." };
  }

  const carrier = clean(fd, "carrier", 40);
  const tracking = clean(fd, "tracking", 60);
  if (type === "despachado") {
    if (!(CARRIERS as readonly string[]).includes(carrier)) return { error: "Para avisar el despacho elige la transportadora." };
    if (carrier !== DIRECT_CARRIER && !tracking) return { error: "Para avisar el despacho escribe el número de guía." };
  }

  // Evita mandar el mismo aviso dos veces por un doble clic.
  if (!(await rateLimitHit(`aviso-manual:${pair.productId}:${email || name.toLowerCase()}:${type}`, 1, 30_000))) return { error: "Ese pedido ya se creó hace un momento. Revisa la lista de pedidos." };

  // La foto propia deja de ser borrador: se queda con el pedido.
  if (offCatalog && !(await keepDraftPhoto(photo))) return { error: "Esa foto ya no está: súbela de nuevo." };

  const created = await createOrder({
    productId: pair.productId,
    productName: pair.productName,
    brand: pair.brand,
    size,
    condition: pair.condition,
    image: pair.image,
    amount,
    creditCode: "",
    discount: 0,
    fee: 0,
    buyerName: name,
    buyerEmail: email,
    buyerPhone: phone,
    buyerCity: ship?.data.city ?? looseCity,
    shipDepartment: ship?.data.department ?? "",
    shipAddress: ship?.data.address ?? "",
    shipComplement: ship?.data.complement ?? "",
    shipDocument: ship?.data.document ?? looseDocument,
    shipNotes: ship?.data.notes ?? "",
    shipPostal: ship?.data.postal ?? "",
    // Venta por fuera de la página: el anuncio lo escribe el equipo, según la "Ref. anuncio" del mensaje del cliente.
    source: manualSource(clean(fd, "adref", 60)),
    // Sin vendedor: par que no está en la página, o del catálogo cuando el dueño lo vende por su cuenta.
    noSeller: offCatalog || ownerChoice !== "revendedor",
  });
  if (ownerChoice === "casa") await saveOrderOwner(created.id, { kind: "casa", name: "", phone: "", document: "", payout: 0 });
  if (ownerChoice === "vendedor") await saveOrderOwner(created.id, { kind: "vendedor", name: ownerName, phone: ownerPhone, document: ownerDocument, payout: ownerPayout });

  // Deja el pedido en el paso del mensaje, para que el seguimiento y el correo muestren lo mismo.
  const start = type === "en_camino" ? "hacia_verificacion" : type === "recibido" || type === "verificado" ? "preparando" : "por_preparar";
  if (!(await markManualPaid(created.id, channel, start))) return { error: "No se pudo crear el pedido. Intenta de nuevo." };
  if (type === "verificado") await saveVerification(created.id, { checks: VERIF_CHECKS.map((c) => c.key), by: admin.displayName || admin.username, note: "" });
  if (type === "despachado" || type === "entregado") {
    const r = await updateFulfillment(created.id, { step: type, carrier, tracking, note: "" });
    if (!r.ok) return { error: r.error };
  }

  if (encargo && !(await startEncargo(created.id, deposit))) return { error: "No se pudo crear el encargo. Intenta de nuevo." };

  const order = await getOrderById(created.id);
  if (!order) return { error: "No se pudo crear el pedido. Intenta de nuevo." };
  // Si la venta trae correo, el cliente entra a Contactos (la lista de los correos a la comunidad).
  if (order.buyerEmail) after(() => addOrderContact(order));
  const mail =
    encargo ? buyerEncargoEmail(order, "pedido")
    : type === "confirmada" ? buyerPaidEmail(order)
    : type === "en_camino" ? buyerOnTheWayEmail(order)
    : type === "recibido" ? buyerReceivedEmail(order)
    : type === "verificado" ? buyerVerifiedEmail(order)
    : type === "despachado" ? buyerShippedEmail(order)
    : buyerDeliveredEmail(order);
  if (type === "confirmada") await markEmailed(order.id);
  const kind: OrderMailKind = encargo ? "encargo_pedido" : type === "confirmada" ? "confirmacion" : type;
  const sent = email ? await sendOrderEmail(order, kind, mail) : null;
  const pushStep: OrderPushStep = type === "en_camino" || type === "recibido" || type === "verificado" || type === "despachado" || type === "entregado" ? type : "confirmada";
  after(() => (encargo ? pushEncargoStep(order, "pedido") : pushOrderStep(order, pushStep)));
  // La venta pasa sola a la hoja de ventas (si está conectada). Si falla, se reintenta al abrir la lista de pedidos.
  after(() => syncSalesSheet().catch(() => undefined));

  revalidatePath("/admin/pedidos");
  redirect(`/admin/pedidos?ok=${encodeURIComponent(order.reference)}&g=${encargo ? "20" : "4"}&m=${sent ? (sent.ok ? "1" : "0") : "sin"}#${order.reference}`);
}
