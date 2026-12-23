import { siteConfig } from "@/config/site";
import { formatPrice } from "@/lib/format";
import { buildGeneralWhatsAppLink } from "@/lib/whatsapp";
import type { CatalogOrder } from "@/lib/catalog-orders";
import { shippingLine } from "@/lib/shipping-shared";
import { isMessenger } from "@/lib/fulfillment-shared";
import { pickupAddress, pickupNameOf } from "@/lib/delivery-shared";
import { messengerSteps, shippingSteps, stepsFor, verificationSteps, type Step } from "@/lib/order-steps";
import { sourceLabel } from "@/lib/attribution-shared";
import { manualChannel } from "@/lib/sale-shared";

/** Página pública donde el comprador ve en qué va su pedido (solo con la referencia, sin cuenta). */
export const trackingUrl = (o: CatalogOrder) => `${siteConfig.siteUrl.replace(/\/$/, "")}/pedido/${o.reference}`;

const shipTo = (o: CatalogOrder) => shippingLine({ department: o.shipDepartment, city: o.buyerCity, address: o.shipAddress, complement: o.shipComplement });

/** Un dato dentro de un bloque [producto:] / [paso:] del correo: sin los caracteres que lo separan. */
const cell = (s: string) => s.replace(/[|\]\r\n]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Foto de un par para la fila de un correo. Las fotos del catálogo no tienen fondo y muchos correos las pintan sobre negro:
 * se piden a /api/email-foto, que las pone sobre el gris claro de las tarjetas y las devuelve en JPEG (480 px, se ve nítida al doble).
 */
export function emailPhoto(image: string, base: string): string {
  const s = image.trim();
  if (s.startsWith("https://")) return s;
  const m = s.match(/^\/products\/([A-Za-z0-9][A-Za-z0-9._-]{0,80}\.(?:webp|png|jpe?g))$/);
  if (m) return `${base}/api/email-foto?f=${m[1]}&w=480&bg=f5f5f5`;
  return s.startsWith("/") ? `${base}/_next/image?url=${encodeURIComponent(s)}&w=640&q=75` : "-";
}

/**
 * Fila del par comprado, como en el seguimiento de la página: foto pequeña a la izquierda y a la derecha nombre y talla.
 * Las rutas del catálogo (/products/…) se vuelven enlaces completos para que la foto cargue en el correo.
 */
function productRow(o: CatalogOrder): string[] {
  const img = emailPhoto(o.image, siteConfig.siteUrl.replace(/\/$/, ""));
  const name = `${o.brand} ${o.productName}`.trim().replace(/^(\S+) \1 /, "$1 ");
  const detail = `${o.size && o.size !== "Única" ? `Talla: ${o.size}` : "Talla única"} · ${o.condition}`;
  return [`[producto: ${cell(img)} | ${cell(name)} | ${cell(detail)}]`, ""];
}

/**
 * Fotos que tomó el equipo al recibir el par, dentro del correo (cuadrícula grande) y con un título. Solo si hay fotos.
 * Cada foto se pide con la referencia del pedido (misma regla que la página del pedido): /pedido/REF/foto/ID.
 */
function photosBlock(o: CatalogOrder, photoIds: number[]): string[] {
  if (photoIds.length === 0) return [];
  const base = siteConfig.siteUrl.replace(/\/$/, "");
  return ["## Fotos de tu par", "", `[fotos: ${photoIds.map((id) => `${base}/pedido/${o.reference}/foto/${id}`).join(" | ")}]`, ""];
}

/** "Estado del pedido": la misma línea de pasos con checks que ve el comprador en la página del pedido. */
function statusTimeline(o: CatalogOrder, steps: Step[] = verificationSteps(o), heading = "Estado del pedido"): string[] {
  const current = steps.findIndex((s) => !s.done);
  return [
    `## ${heading}`,
    "",
    ...steps.map((s, i) => `[paso: ${s.done ? "ok" : i === current ? "actual" : "no"} | ${cell(s.title)} | ${cell(s.text)} | ${cell(s.extra ?? "")}]`),
    "",
  ];
}

/** Confirmación al comprador. */
export function buyerPaidEmail(o: CatalogOrder): { subject: string; body: string } {
  // Venta cerrada por WhatsApp o Instagram: ya acordaron todo ahí, así que no se vuelve a pedir confirmar dirección ni envío.
  const manual = Boolean(manualChannel(o.paymentMethod));
  const pickup = o.delivery === "recogida";
  const wa = buildGeneralWhatsAppLink(manual ? `Hola! Sobre mi pedido ${o.reference} (${o.productName}): ` : `Hola! Acabo de pagar mi pedido ${o.reference} (${o.productName}${o.size ? ` talla ${o.size}` : ""}). ${pickup ? "¿Coordinamos la recogida?" : "Tengo una consulta."}`);
  const included = [o.shipFee > 0 ? `${formatPrice(o.shipFee)} de envío` : "", o.fee > 0 ? `${formatPrice(o.fee)} de costo del pago en línea` : ""].filter(Boolean);
  return {
    subject: manual ? `Tu compra está confirmada: ${o.productName} 🔥` : `Pago recibido: ${o.productName} 🔥`,
    body: [
      manual ? "# ¡Compra ==confirmada==!" : "# ¡Pago ==recibido==!",
      "",
      `Hola ${o.buyerName.split(" ")[0]}, ya tenemos tu pago. ¡Gracias por comprar en Pitsneakers!`,
      "",
      ...productRow(o),
      ...statusTimeline(o),
      `> **Pedido:** ${o.reference}`,
      ...(manual ? [] : [`> **Total pagado:** ${formatPrice(o.amount)}${included.length ? ` (incluye ${included.join(" y ")})` : ""}`]),
      ...(o.discount > 0 ? [`> **Crédito aplicado:** ${formatPrice(o.discount)} (${o.creditCode})`] : []),
      "",
      ...(pickup
        ? [
            `- **Entrega:** la recoges en nuestro punto de verificación en ${siteConfig.verificationPoint.city}, sin costo de envío.`,
            ...(pickupNameOf(o.shipNotes) ? [`- **Recoge:** ${pickupNameOf(o.shipNotes)}. Debe llevar su cédula. Si va a ir otra persona, avísanos por WhatsApp.`] : []),
          ]
        : o.shipAddress ? [`- **Enviamos a:** ${shipTo(o)}`] : []),
      pickup
        ? "- Cuando tu par esté verificado y listo te avisamos por correo con la dirección, y coordinamos contigo el día y la hora por WhatsApp."
        : "- Te avisamos por correo en cada paso: cuando llegue a verificación, cuando esté verificado y cuando lo despachemos con el número de guía.",
      "- Puedes ver en qué va tu pedido cuando quieras con el botón de abajo.",
      "",
      `[boton: Ver el estado de mi pedido | ${trackingUrl(o)}]`,
      `[boton: Escribirnos por WhatsApp | ${wa}]`,
      "",
      "Guarda este correo: la referencia del pedido es tu comprobante.",
      "",
      "Cuando te llegue tu pedido, cuéntanos cómo te fue: toma un minuto y no necesitas crear cuenta.",
      "",
      `[boton: Dejar mi reseña | ${siteConfig.siteUrl.replace(/\/$/, "")}/resena?ref=${o.reference}]`,
      "",
      "**Equipo Pitsneakers**",
    ].join("\n"),
  };
}

/** Aviso al equipo (info@) de que entró un pago. */
export function teamPaidEmail(o: CatalogOrder, test: boolean): { subject: string; body: string } {
  const wa = `https://wa.me/57${o.buyerPhone.replace(/\D/g, "").slice(-10)}`;
  return {
    subject: `${test ? "[PRUEBA] " : ""}💰 Pedido pagado ${o.reference}: ${o.productName}`,
    body: [
      `# ${test ? "Pago de prueba" : "Nuevo pago"} ==${formatPrice(o.amount)}==`,
      "",
      ...productRow(o),
      `> **Referencia:** ${o.reference}`,
      `> **Comprador:** ${o.buyerName}`,
      `> **Correo:** ${o.buyerEmail}`,
      `> **Teléfono:** ${o.buyerPhone}`,
      `> **Ciudad:** ${o.buyerCity || "—"}`,
      ...(o.delivery === "recogida"
        ? [
            `> **Entrega:** RECOGE en el punto de verificación (no hay que comprar guía ni enviar nada)`,
            ...(pickupNameOf(o.shipNotes) ? [`> **Recoge:** ${pickupNameOf(o.shipNotes)}${o.shipDocument ? ` · CC ${o.shipDocument}` : ""} (pedirle la cédula al entregar)`] : []),
          ]
        : o.shipAddress
          ? [
              `> **Enviar a:** ${shipTo(o)}`,
              ...(o.shipFee > 0 ? [`> **Envío cobrado al comprador:** ${formatPrice(o.shipFee)}`] : []),
              ...(o.shipDocument ? [`> **Cédula:** ${o.shipDocument}`] : []),
              ...(o.shipNotes ? [`> **Indicaciones:** ${o.shipNotes}`] : []),
            ]
          : []),
      `> **Medio:** ${o.paymentMethod || "—"}`,
      ...(o.source ? [`> **Llegó por:** ${sourceLabel(o.source)}`] : []),
      ...(o.discount > 0 ? [`> **Crédito de trivia aplicado:** ${formatPrice(o.discount)} (${o.creditCode})`] : []),
      "",
      "Confirma que el par sigue disponible. Si no hay stock, devuelve el pago desde el panel de Wompi.",
      "",
      `[boton: Escribirle al comprador | ${wa}]`,
      `[boton: Ver pedidos | ${siteConfig.siteUrl.replace(/\/$/, "")}/admin/pedidos]`,
    ].join("\n"),
  };
}

/** Aviso al comprador de que su pedido salió, con transportadora y número de guía. */
export function buyerShippedEmail(o: CatalogOrder, photoIds: number[] = []): { subject: string; body: string } {
  // Pedido que el comprador recoge: en vez de la guía, le decimos dónde recogerlo y coordinamos por WhatsApp.
  if (o.delivery === "recogida") {
    const waPickup = buildGeneralWhatsAppLink(`Hola! Voy a recoger mi pedido ${o.reference} (${o.productName}). ¿Qué día y hora te queda bien?`);
    return {
      subject: `Tu pedido está listo para recoger: ${o.productName} 📍`,
      body: [
        "# Tu pedido está ==listo== para recoger",
        "",
        `Hola ${o.buyerName.split(" ")[0]}, tu par ya pasó la verificación y te espera. Aquí tienes el detalle:`,
        "",
        ...productRow(o),
        ...photosBlock(o, photoIds),
        ...statusTimeline(o, stepsFor(o)),
        `> **Pedido:** ${o.reference}`,
        `> **Recoges en:** ${pickupAddress()} · ${siteConfig.verificationPoint.city}`,
        ...(pickupNameOf(o.shipNotes) ? [`> **Recoge:** ${pickupNameOf(o.shipNotes)}`] : []),
        "",
        "- Escríbenos por WhatsApp para coordinar el día y la hora de la recogida.",
        "- **Lleva tu cédula o documento de identidad original:** lo validamos al entregar el par. Sin documento no podemos entregarlo.",
        "- Ten a la mano la referencia de tu pedido (la ves arriba).",
        "- Si va a recoger otra persona, avísanos antes por WhatsApp con su nombre y número de cédula; esa persona también debe llevar su documento.",
        "- Si algo no sale como esperabas, respóndenos a este correo o escríbenos por WhatsApp y lo resolvemos.",
        "",
        `[boton: Coordinar la recogida por WhatsApp | ${waPickup}]`,
        `[boton: Ver el estado de mi pedido | ${trackingUrl(o)}]`,
        "",
        "**Equipo Pitsneakers**",
      ].join("\n"),
    };
  }
  if (isMessenger(o))
    return guideEmail(o, {
      subject: `Tu ${o.productName} ya salió con nuestro mensajero 🛵`,
      title: "Tu pedido ==ya salió==",
      intro: "tu par ya pasó la verificación y nuestro mensajero salió a llevártelo.",
      bullets: ["Ten el celular a la mano: el mensajero puede llamarte o escribirte al llegar.", "Procura que haya alguien para recibirlo. Si no vas a estar, escríbenos por WhatsApp ya mismo."],
      photoIds,
    });
  return guideEmail(o, {
    subject: `Tu pedido fue despachado: ${o.productName} 📦${o.tracking ? ` Guía ${o.tracking}` : ""}`,
    title: "Tu pedido fue ==despachado==",
    intro: `tu par ya pasó la verificación y lo entregamos a ${o.carrier || "la transportadora"}. Desde ahora te avisamos por correo cada vez que avance.`,
    bullets: [
      o.tracking ? "Guarda el número de guía: con él puedes ver el recorrido en la página de la transportadora." : "Apenas la transportadora nos dé el número de guía te lo mandamos.",
      "Procura que haya alguien para recibirlo; las transportadoras suelen intentar la entrega más de una vez.",
    ],
    photoIds,
  });
}

/**
 * Correo de la segunda etapa del pedido, desde que sale: la guía arriba y el recorrido que reporta la transportadora
 * (despachado, en camino, en reparto, entregado). Es otro formato que el de la verificación, que termina en el despacho.
 */
function guideEmail(
  o: CatalogOrder,
  m: { subject: string; title: string; intro: string; bullets: string[]; photoIds?: number[]; review?: boolean },
): { subject: string; body: string } {
  const wa = buildGeneralWhatsAppLink(`Hola! Tengo una consulta sobre el envío de mi pedido ${o.reference} (${o.productName}).`);
  const review = `${siteConfig.siteUrl.replace(/\/$/, "")}/resena?ref=${o.reference}`;
  // Mensajero propio: no hay guía ni transportadora, y el recorrido lo marca el equipo a mano.
  const messenger = isMessenger(o);
  return {
    subject: m.subject,
    body: [
      messenger ? "[etiqueta: ENTREGA CON MENSAJERO]" : "[etiqueta: SEGUIMIENTO DE TU ENVÍO]",
      `# ${m.title}`,
      "",
      `Hola ${o.buyerName.split(" ")[0]}, ${m.intro}`,
      "",
      ...productRow(o),
      ...(messenger ? ["> **Entrega:** Mensajero de Pitsneakers"] : o.carrier ? [`> **Transportadora:** ${o.carrier}`] : []),
      ...(o.tracking ? [`> **Número de guía:** ${o.tracking}`] : []),
      ...(o.shipAddress ? [`> **${o.fulfillment === "entregado" ? "Entregado en" : "Va para"}:** ${shipTo(o)}`] : []),
      `> **Pedido:** ${o.reference}`,
      "",
      ...(messenger ? statusTimeline(o, messengerSteps(o), "Recorrido de tu entrega") : statusTimeline(o, shippingSteps(o), "Recorrido de tu guía")),
      ...photosBlock(o, m.photoIds ?? []),
      ...m.bullets.map((b) => `- ${b}`),
      "",
      ...(m.review ? [`[boton: Contar cómo me fue | ${review}]`] : [`[boton: Seguir mi envío | ${trackingUrl(o)}]`]),
      `[boton: Escribirnos por WhatsApp | ${wa}]`,
      "",
      "**Equipo Pitsneakers**",
    ].join("\n"),
  };
}

/** Aviso al comprador de que la transportadora ya recogió el paquete y va viajando. */
export function buyerInTransitEmail(o: CatalogOrder): { subject: string; body: string } {
  return guideEmail(o, {
    subject: `Tu ${o.productName} va en camino 🚚`,
    title: "Tu pedido va ==en camino==",
    intro: `${o.carrier || "la transportadora"} ya tiene tu paquete y va viajando hacia tu ciudad.`,
    bullets: ["Te volvemos a escribir cuando salga a reparto, para que haya alguien pendiente de recibirlo.", "Si necesitas cambiar algo de la entrega, escríbenos por WhatsApp cuanto antes."],
  });
}

/** Aviso al comprador de que el paquete salió a reparto: hoy puede llegar, conviene que haya alguien. */
export function buyerOutForDeliveryEmail(o: CatalogOrder): { subject: string; body: string } {
  return guideEmail(o, {
    subject: `Tu ${o.productName} sale a reparto hoy 🚚`,
    title: "Tu pedido ==sale a reparto==",
    intro: "tu paquete ya está en ruta de entrega y puede llegar hoy.",
    bullets: ["Procura que haya alguien para recibirlo: lleva un par verificado y la transportadora pide quién firme.", "Si no vas a estar, escríbenos por WhatsApp y vemos cómo resolverlo."],
  });
}

/** Aviso al comprador de que la transportadora no pudo entregar: pide coordinar para no perder el paquete. */
export function buyerDeliveryAttemptEmail(o: CatalogOrder): { subject: string; body: string } {
  return guideEmail(o, {
    subject: `No pudieron entregar tu ${o.productName}: coordinemos 📦`,
    title: "La transportadora ==no pudo entregar==",
    intro: "la transportadora intentó entregar tu paquete y no pudo.",
    bullets: [
      "Suelen intentarlo de nuevo, pero si tienen que devolverlo se complica. Escríbenos por WhatsApp para coordinar cuanto antes.",
      ...(o.shipAddress ? ["Revisa arriba la dirección registrada. Si algo está mal, avísanos para corregirlo con la transportadora."] : []),
    ],
  });
}

/** Aviso al comprador (entrega con mensajero propio) de que el mensajero está a pocos minutos. Lo manda el equipo desde el panel. */
export function buyerArrivingEmail(o: CatalogOrder): { subject: string; body: string } {
  return guideEmail(o, {
    subject: `Tu ${o.productName} llega en unos minutos 🛵`,
    title: "Tu pedido ==está por llegar==",
    intro: "nuestro mensajero está a pocos minutos de tu dirección.",
    bullets: ["Ten el celular a la mano y alguien pendiente en la puerta o la portería.", "Si no puedes recibirlo en este momento, escríbenos por WhatsApp ya mismo."],
  });
}

/** Aviso al comprador de que el paquete lo espera en una sucursal de la transportadora. */
export function buyerAtBranchEmail(o: CatalogOrder): { subject: string; body: string } {
  return guideEmail(o, {
    subject: `Tu ${o.productName} te espera en sucursal 📍`,
    title: "Tu pedido está ==en sucursal==",
    intro: `tu paquete está disponible para recoger en una sucursal de ${o.carrier || "la transportadora"}.`,
    bullets: ["Lleva tu cédula y el número de guía que ves arriba.", "Las sucursales guardan los paquetes pocos días: recógelo cuanto antes. Si no sabes cuál es, escríbenos por WhatsApp y te ayudamos."],
  });
}

/** Aviso al equipo (info@) de que la transportadora reportó un problema con un envío. */
export function teamShipmentIssueEmail(o: CatalogOrder, issue: string): { subject: string; body: string } {
  const wa = `https://wa.me/57${o.buyerPhone.replace(/\D/g, "").slice(-10)}`;
  return {
    subject: `⚠️ Problema con el envío ${o.reference}: ${issue}`,
    body: [
      `# Envío con ==problema==`,
      "",
      ...productRow(o),
      `> **Estado que reporta la transportadora:** ${issue}`,
      `> **Pedido:** ${o.reference}`,
      `> **Comprador:** ${o.buyerName} · ${o.buyerPhone}`,
      ...(o.carrier ? [`> **Transportadora:** ${o.carrier}${o.tracking ? ` · guía ${o.tracking}` : ""}`] : []),
      ...(o.shipAddress ? [`> **Enviado a:** ${shipTo(o)}`] : []),
      "",
      "El pedido quedó marcado como **Incidencia** en el panel. Revisa con la transportadora y avísale al comprador.",
      "",
      `[boton: Escribirle al comprador | ${wa}]`,
      `[boton: Ver pedidos | ${siteConfig.siteUrl.replace(/\/$/, "")}/admin/pedidos?f=incidencia]`,
    ].join("\n"),
  };
}

/** Correo de avance de un paso intermedio: par, línea de estado actualizada y botón al seguimiento. */
function stepEmail(o: CatalogOrder, subject: string, title: string, intro: string, bullets: string[], photoIds: number[] = []): { subject: string; body: string } {
  const wa = buildGeneralWhatsAppLink(`Hola! Tengo una consulta sobre mi pedido ${o.reference} (${o.productName}).`);
  return {
    subject,
    body: [
      `# ${title}`,
      "",
      `Hola ${o.buyerName.split(" ")[0]}, ${intro}`,
      "",
      ...productRow(o),
      ...photosBlock(o, photoIds),
      ...statusTimeline(o),
      `> **Pedido:** ${o.reference}`,
      "",
      ...bullets.map((b) => `- ${b}`),
      "",
      `[boton: Ver el estado de mi pedido | ${trackingUrl(o)}]`,
      `[boton: Escribirnos por WhatsApp | ${wa}]`,
      "",
      "**Equipo Pitsneakers**",
    ].join("\n"),
  };
}

/** Aviso de que el par viene en camino a nuestro punto de verificación. */
export function buyerOnTheWayEmail(o: CatalogOrder): { subject: string; body: string } {
  return stepEmail(o, `Tu ${o.productName} va en camino a verificación`, "Tu par va ==en camino== a verificación", "tu par ya viene en camino a nuestro punto de verificación.", [
    `Cuando llegue lo revisamos a fondo antes de ${o.delivery === "recogida" ? "entregártelo" : "enviártelo"}.`,
    "Te avisamos por correo en cada paso; también puedes verlo cuando quieras con el botón de abajo.",
  ]);
}

/** Aviso de que el par ya llegó al punto de verificación. */
export function buyerReceivedEmail(o: CatalogOrder): { subject: string; body: string } {
  return stepEmail(o, `Recibimos tu ${o.productName}`, "Ya ==recibimos== tu par", "tu par ya está en nuestro punto de verificación.", [
    "Ahora lo revisamos físicamente (autenticidad, estado y talla) y lo empacamos con protección.",
    "Cuando termine la verificación te avisamos.",
  ]);
}

/** Aviso de que el par pasó la verificación. */
export function buyerVerifiedEmail(o: CatalogOrder, photoIds: number[] = []): { subject: string; body: string } {
  return stepEmail(o, `Tu ${o.productName} fue verificado ✅`, "Tu par fue ==verificado==", "tu par pasó nuestra verificación: autenticidad, estado y talla revisados.", [
    ...(photoIds.length > 0 ? ["Arriba van las fotos que tomamos de tu par al recibirlo; también las ves en la página de tu pedido."] : []),
    o.delivery === "recogida" ? "Lo dejamos empacado con protección, listo para que lo recojas." : "Lo dejamos empacado con protección, listo para salir.",
    o.delivery === "recogida" ? "En cuanto esté listo te avisamos con la dirección para recogerlo." : "En cuanto lo despachemos te mandamos la guía por correo.",
  ], photoIds);
}

/** Las fotos del par ya verificado, cuando el aviso de verificado salió sin ellas o se tomaron más después. */
export function buyerPhotosEmail(o: CatalogOrder, photoIds: number[]): { subject: string; body: string } {
  return stepEmail(o, `Las fotos de tu ${o.productName} 📸`, "Las fotos de ==tu par==", "aquí van las fotos que le tomamos a tu par en nuestra verificación.", [
    "Autenticidad, estado y talla ya están revisados.",
    "También las ves cuando quieras en la página de tu pedido, con el botón de abajo.",
  ], photoIds);
}

/** Aviso de entrega y petición de reseña, justo cuando el cliente ya tiene el par. */
export function buyerDeliveredEmail(o: CatalogOrder): { subject: string; body: string } {
  // Pedido que viajó con transportadora: mismo formato de la guía, con el recorrido completo y la reseña como botón principal.
  if (o.delivery !== "recogida")
    return guideEmail(o, {
      subject: `Tu ${o.productName} ya llegó: cuéntanos cómo te fue ⭐`,
      title: "Tu pedido ==llegó==",
      intro: isMessenger(o) ? "nuestro mensajero ya te entregó tu paquete. ¡A estrenar!" : "la transportadora nos confirmó que ya recibiste tu paquete. ¡A estrenar!",
      bullets: [
        "Cuéntanos cómo fue tu experiencia: toma un minuto, no necesitas cuenta y ayuda a que más gente compre con confianza.",
        "Si algo no está bien con tu par, escríbenos cuanto antes y lo revisamos contigo.",
      ],
      review: true,
    });
  const wa = buildGeneralWhatsAppLink(`Hola! Sobre mi pedido ${o.reference} (${o.productName}): `);
  return {
    subject: `¿Ya tienes tu ${o.productName}? Cuéntanos cómo te fue`,
    body: [
      "# Tu pedido ==llegó==",
      "",
      `Hola ${o.buyerName.split(" ")[0]}, marcamos tu pedido como entregado. ¡Disfrútalo!`,
      "",
      ...productRow(o),
      ...statusTimeline(o, stepsFor(o)),
      `> **Pedido:** ${o.reference}`,
      "",
      "- Si algo no está bien con tu par, escríbenos cuanto antes y lo revisamos contigo.",
      "- Si todo salió bien, tu reseña ayuda a que más gente compre con confianza. Toma un minuto y no necesitas cuenta.",
      "",
      `[boton: Dejar mi reseña | ${siteConfig.siteUrl.replace(/\/$/, "")}/resena?ref=${o.reference}]`,
      `[boton: Escribirnos por WhatsApp | ${wa}]`,
      "",
      "**Equipo Pitsneakers**",
    ].join("\n"),
  };
}
