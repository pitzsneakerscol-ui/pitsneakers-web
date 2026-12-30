/** Menú del panel del dueño: seis grupos, cada uno con sus pantallas (salen como pestañas arriba de la página). */
export type BadgeKey = "today" | "verif" | "questions" | "used" | "reviews";

export interface AdminPage {
  href: string;
  label: string;
  /** Qué se hace ahí, en una línea: sale en el buscador del panel. */
  hint: string;
  /** Otras palabras con las que se puede buscar. */
  words?: string;
  badge?: BadgeKey;
}

export interface AdminGroup {
  id: "hoy" | "pedidos" | "pares" | "vendedores" | "clientes" | "promos";
  label: string;
  pages: AdminPage[];
}

export const ADMIN_GROUPS: AdminGroup[] = [
  {
    id: "hoy",
    label: "Hoy",
    pages: [
      { href: "/admin", label: "Por hacer", hint: "Lo que necesita tu atención ahora", words: "inicio resumen pendientes numeros", badge: "today" },
      { href: "/admin/semana", label: "Resumen semanal", hint: "Cómo fue la semana", words: "informe reporte" },
    ],
  },
  {
    id: "pedidos",
    label: "Pedidos",
    pages: [
      { href: "/admin/pedidos", label: "Pedidos", hint: "Ventas, guías, envíos y encargos", words: "venta guia skydropx despachar envio encargo wompi mensajero" },
      { href: "/admin/verificaciones", label: "Verificar pares", hint: "Subir las fotos y marcar el par como verificado", words: "verificacion fotos revisar autentico", badge: "verif" },
      { href: "/admin/pedidos/nuevo", label: "Crear pedido", hint: "Venta de WhatsApp o Instagram, o encargo con abono", words: "nuevo venta encargo abono registrar" },
      { href: "/admin/pedidos/skydropx", label: "Guías de Skydropx", hint: "Unir a su pedido las guías hechas en Skydropx", words: "envio transportadora rastreo interrapidisimo estado" },
      { href: "/admin/pedidos/hoja", label: "Hoja de ventas", hint: "La conexión con el Excel de ventas", words: "excel google sheets fenix" },
    ],
  },
  {
    id: "pares",
    label: "Pares",
    pages: [
      { href: "/admin/precios", label: "Publicados y precios", hint: "Cambiar el precio de un par de la página", words: "catalogo precio producto" },
      { href: "/admin/catalogo", label: "Por publicar", hint: "Subir fotos y publicar pares de los vendedores", words: "actualizar catalogo foto completar" },
      { href: "/admin/inventario", label: "Inventario", hint: "Todo lo que tienen los vendedores", words: "stock tallas exportar csv" },
      { href: "/admin/usados", label: "Usados", hint: "Pares usados por revisar", words: "segunda condicion", badge: "used" },
      { href: "/admin/novedades", label: "Movimientos de stock", hint: "Qué entró y qué salió del inventario", words: "novedades cambios" },
    ],
  },
  {
    id: "vendedores",
    label: "Vendedores",
    pages: [
      { href: "/admin/revendedores", label: "Vendedores", hint: "Las cuentas de los revendedores", words: "revendedor cuenta contrasena clave" },
      { href: "/admin/disponibilidad", label: "Confirmar inventario", hint: "Qué vendedores confirmaron esta semana que sus pares siguen disponibles", words: "disponibilidad stock semanal lunes consultar agotado" },
      { href: "/admin/consultas", label: "Consultas", hint: "Preguntas de precio de los vendedores", words: "mercado preguntas responder", badge: "questions" },
      { href: "/admin/ventas", label: "Ventas de la red", hint: "Lo que han vendido los vendedores", words: "ganancia comision" },
      { href: "/admin/pagos", label: "Cobros", hint: "Pagos pendientes y vencidos", words: "pagos deuda vencido" },
    ],
  },
  {
    id: "clientes",
    label: "Clientes",
    pages: [
      { href: "/admin/contactos", label: "Contactos", hint: "La lista de correos de la comunidad", words: "emails lista base datos" },
      { href: "/admin/ofertas-clientes", label: "Ofertas recibidas", hint: "Clientes que ofrecen un precio por un par", words: "ofertas negociar responder" },
      { href: "/admin/lista-espera", label: "Lista de espera", hint: "Quién espera un par o una talla", words: "avisar talla" },
      { href: "/admin/resenas", label: "Reseñas", hint: "Aprobar las opiniones de los clientes", words: "opiniones estrellas qr", badge: "reviews" },
      { href: "/admin/compradores", label: "Compradores", hint: "Tu libreta de compradores", words: "libreta" },
      { href: "/admin/whatsapp", label: "Bot de WhatsApp", hint: "Respuestas automáticas y reactivación", words: "chat automatico reactivacion" },
    ],
  },
  {
    id: "promos",
    label: "Promociones",
    pages: [
      { href: "/admin/contactos/campana", label: "Campaña de correo", hint: "Mandar un correo a toda la comunidad", words: "email marketing masivo prueba" },
      { href: "/admin/correos", label: "Correo a una persona", hint: "Escribirle a un vendedor o cliente", words: "redactar email" },
      { href: "/admin/plantillas", label: "Plantillas", hint: "Los textos de los correos", words: "textos" },
      { href: "/admin/avisos", label: "Avisos en la app", hint: "Notificaciones al celular", words: "push notificacion" },
      { href: "/admin/ofertas", label: "Descuentos", hint: "Ofertas de la página", words: "ofertas promocion rebaja" },
      { href: "/admin/black-friday", label: "Black Friday", hint: "Precios de Black Friday", words: "descuento" },
      { href: "/admin/subasta", label: "Subasta", hint: "Crear y seguir la subasta", words: "puja" },
      { href: "/admin/trivia", label: "Trivia", hint: "Trivia en vivo", words: "juego" },
    ],
  },
];

const ALL = ADMIN_GROUPS.flatMap((g) => g.pages.map((p) => ({ ...p, group: g })));

/** Pantalla del menú a la que corresponde una ruta: la de dirección más larga que coincida. */
export function adminPageOf(pathname: string) {
  return ALL.filter((p) => pathname === p.href || (p.href !== "/admin" && pathname.startsWith(`${p.href}/`))).sort((a, b) => b.href.length - a.href.length)[0];
}

const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Buscador del panel: todas las palabras tienen que estar en el nombre, la explicación o las palabras extra. */
export function searchAdminPages(query: string) {
  // Sin la "s" final: "correos" también encuentra "correo".
  const words = fold(query).split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
  if (words.length === 0) return ALL;
  return ALL.map((p) => {
    const name = fold(p.label);
    const hay = `${name} ${fold(p.hint)} ${p.words ?? ""} ${fold(p.group.label)}`;
    return { p, ok: words.every((w) => hay.includes(w)), first: name.startsWith(words[0]) ? 0 : 1 };
  }).filter((r) => r.ok).sort((a, b) => a.first - b.first).map((r) => r.p);
}
