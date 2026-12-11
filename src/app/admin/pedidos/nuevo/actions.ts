"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { rateLimitHit, requireAdmin } from "@/lib/auth";
import { createOrder, getOrderById, markEmailed, markManualPaid, saveVerification, updateFulfillment } from "@/lib/catalog-orders";
import { getAllProducts } from "@/lib/products";
import { isEmail } from "@/lib/reseller-shared";
import { parseShipping } from "@/lib/shipping-shared";
import { CARRIERS, DIRECT_CARRIER } from "@/lib/fulfillment-shared";
import { VERIF_CHECKS } from "@/lib/verification-shared";
import { buyerDeliveredEmail, buyerOnTheWayEmail, buyerPaidEmail, buyerReceivedEmail, buyerShippedEmail, buyerVerifiedEmail } from "@/lib/order-emails";
import { isEmailConfigured } from "@/lib/email";
import { sendOrderEmail, type OrderMailKind } from "@/lib/order-mail-log";
import { OFF_CATALOG_ID, isMessageType, isSaleChannel, type SaleState } from "@/lib/sale-shared";
import { MODEL_PHOTO, keepDraftPhoto } from "@/lib/catalog-models";
import { after } from "next/server";
import { pushOrderStep, type OrderPushStep } from "@/lib/push-events";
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

  const name = clean(fd, "name", 80);
  const email = clean(fd, "email", 120).toLowerCase();
  if (name.length < 2) return { error: "Escribe el nombre del cliente." };
  // El correo es opcional: sin él el pedido se crea igual y el seguimiento se le pasa por el chat.
  if (email && !isEmail(email)) return { error: "Ese correo no es válido. Corrígelo o déjalo vacío." };
  if (email && !isEmailConfigured()) return { error: "El correo no está configurado (RESEND_API_KEY y EMAIL_FROM en Vercel): deja el correo vacío para crear el pedido sin aviso." };

  const type = clean(fd, "type", 20);
  if (!isMessageType(type)) return { error: "Elige el tipo de mensaje." };

  // Datos de envío (opcionales): con ellos el pedido queda listo para comprar la guía de Skydropx desde la lista.
  const phone = clean(fd, "phone", 20).replace(/\D/g, "").replace(/^57(?=\d{10}$)/, "");
  if (phone && !/^3\d{9}$/.test(phone)) return { error: "El celular debe tener 10 dígitos (empieza por 3) o déjalo vacío." };
  const hasShip = ["department", "city", "address"].some((k) => clean(fd, k, 120));
  const ship = hasShip ? parseShipping(fd) : null;
  if (ship && "error" in ship) return { error: ship.error };
  if (ship && !phone) return { error: "Para dejar listo el envío escribe también el celular de quien recibe: la transportadora lo exige." };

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
    buyerCity: ship?.data.city ?? "",
    shipDepartment: ship?.data.department ?? "",
    shipAddress: ship?.data.address ?? "",
    shipComplement: ship?.data.complement ?? "",
    shipDocument: ship?.data.document ?? "",
    shipNotes: ship?.data.notes ?? "",
    shipPostal: ship?.data.postal ?? "",
    // Venta por fuera de la página: el anuncio lo escribe el equipo, según la "Ref. anuncio" del mensaje del cliente.
    source: manualSource(clean(fd, "adref", 60)),
    // Sin vendedor: par que no está en la página, o del catálogo cuando el dueño lo vende por su cuenta.
    noSeller: offCatalog || clean(fd, "seller", 12) !== "revendedor",
  });

  // Deja el pedido en el paso del mensaje, para que el seguimiento y el correo muestren lo mismo.
  const start = type === "en_camino" ? "hacia_verificacion" : type === "recibido" || type === "verificado" ? "preparando" : "por_preparar";
  if (!(await markManualPaid(created.id, channel, start))) return { error: "No se pudo crear el pedido. Intenta de nuevo." };
  if (type === "verificado") await saveVerification(created.id, { checks: VERIF_CHECKS.map((c) => c.key), by: admin.displayName || admin.username, note: "" });
  if (type === "despachado" || type === "entregado") {
    const r = await updateFulfillment(created.id, { step: type, carrier, tracking, note: "" });
    if (!r.ok) return { error: r.error };
  }

  const order = await getOrderById(created.id);
  if (!order) return { error: "No se pudo crear el pedido. Intenta de nuevo." };
  const mail =
    type === "confirmada" ? buyerPaidEmail(order)
    : type === "en_camino" ? buyerOnTheWayEmail(order)
    : type === "recibido" ? buyerReceivedEmail(order)
    : type === "verificado" ? buyerVerifiedEmail(order)
    : type === "despachado" ? buyerShippedEmail(order)
    : buyerDeliveredEmail(order);
  if (type === "confirmada") await markEmailed(order.id);
  const kind: OrderMailKind = type === "confirmada" ? "confirmacion" : type;
  const sent = email ? await sendOrderEmail(order, kind, mail) : null;
  const pushStep: OrderPushStep = type === "en_camino" || type === "recibido" || type === "verificado" || type === "despachado" || type === "entregado" ? type : "confirmada";
  after(() => pushOrderStep(order, pushStep));

  revalidatePath("/admin/pedidos");
  redirect(`/admin/pedidos?ok=${encodeURIComponent(order.reference)}&g=4&m=${sent ? (sent.ok ? "1" : "0") : "sin"}#${order.reference}`);
}
