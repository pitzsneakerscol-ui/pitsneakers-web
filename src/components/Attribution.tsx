"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { siteConfig } from "@/config/site";
import { SRC_COOKIE, SRC_MAX_AGE, cleanSource, sourceFromParams, sourceTag } from "@/lib/attribution-shared";

/** Rutas del equipo: ahí no se etiqueta nada. */
const INTERNAL = /^\/(admin|cobro|revendedores\/panel)(\/|$)/;

const readCookie = () => {
  const m = document.cookie.match(new RegExp(`(?:^|; )${SRC_COOKIE}=([^;]*)`));
  return cleanSource(m?.[1]);
};

/**
 * Recuerda de qué anuncio llegó la visita y lo deja ver en dos sitios:
 * - en el pedido, porque el servidor lee la cookie al crear la compra;
 * - en el mensaje de WhatsApp, agregando una coletilla corta ("Ref. anuncio: …") al texto que ya trae el enlace.
 */
export default function Attribution() {
  const pathname = usePathname();
  const internal = INTERNAL.test(pathname);

  // Al entrar con un enlace etiquetado (utm_* o fbclid) se guarda el origen por 30 días.
  useEffect(() => {
    if (internal) return;
    const src = sourceFromParams(new URLSearchParams(window.location.search));
    if (!src) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${SRC_COOKIE}=${encodeURIComponent(src)}; Path=/; Max-Age=${SRC_MAX_AGE}; SameSite=Lax${secure}`;
  }, [pathname, internal]);

  // Enlaces al WhatsApp de la tienda: se les agrega la referencia del anuncio justo antes de abrirse.
  useEffect(() => {
    if (internal) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      const href = a?.getAttribute("href") ?? "";
      if (!a || !/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href) || !href.includes(siteConfig.whatsappNumber)) return;
      const tag = sourceTag(readCookie());
      if (!tag) return;
      try {
        const text = new URL(href).searchParams.get("text") ?? "";
        if (text.includes("(Ref. ")) return;
        // Se reescribe solo el parámetro `text` con encodeURIComponent (WhatsApp no entiende el "+" como espacio).
        const next = encodeURIComponent(text ? `${text}\n${tag}` : `Hola! ${tag}`);
        a.setAttribute("href", /[?&]text=/.test(href) ? href.replace(/([?&]text=)[^&#]*/, `$1${next}`) : `${href}${href.includes("?") ? "&" : "?"}text=${next}`);
      } catch {
        // Enlace raro: se deja como está.
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [internal]);

  return null;
}
