"use client";

import type { MouseEvent } from "react";
import { Product } from "@/types/product";
import { buildProductWhatsAppLink } from "@/lib/whatsapp";

function WhatsAppIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.198.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.288.173-1.412-.074-.124-.272-.198-.57-.347z" />
      <path d="M12.001 2C6.478 2 2 6.477 2 12c0 1.986.579 3.836 1.579 5.397L2 22l4.735-1.55A9.953 9.953 0 0 0 12.001 22C17.523 22 22 17.523 22 12S17.523 2 12.001 2zm0 18.2a8.16 8.16 0 0 1-4.256-1.185l-.305-.181-3.045.997.996-2.968-.199-.31A8.163 8.163 0 0 1 3.8 12c0-4.522 3.679-8.2 8.201-8.2 4.521 0 8.199 3.678 8.199 8.2 0 4.522-3.678 8.2-8.199 8.2z" />
    </svg>
  );
}

const CONFETTI_COLORS = ["#c84028", "#ffffff", "#0a0a0a", "#ffd23f"];

function burst(e: MouseEvent<HTMLElement>) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const host = e.currentTarget;
  for (let i = 0; i < 16; i++) {
    const bit = document.createElement("span");
    const angle = (Math.PI * 2 * i) / 16 + Math.random() * 0.4;
    const dist = 50 + Math.random() * 60;
    bit.className = "confetti-bit";
    bit.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    bit.style.borderRadius = i % 3 === 0 ? "50%" : "1px";
    bit.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    bit.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
    bit.style.setProperty("--rot", `${Math.random() * 540 - 270}deg`);
    host.appendChild(bit);
    setTimeout(() => bit.remove(), 900);
  }
}

export function WhatsAppButtonLarge({
  product,
  size,
  className = "",
  consult = false,
}: {
  product: Product;
  size?: string;
  className?: string;
  /** El vendedor no ha confirmado el par: el botón pregunta si sigue disponible. */
  consult?: boolean;
}) {
  const href = buildProductWhatsAppLink(product, size, consult);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={burst}
      className={`btn-pop wa-pulse relative inline-flex items-center justify-center gap-2 w-full sm:w-auto rounded-full bg-whatsapp px-8 py-4 text-base font-semibold text-white hover:bg-whatsapp-dark ${className}`}
    >
      <WhatsAppIcon className="h-5 w-5" />
      {consult ? "Consultar disponibilidad" : "Consultar por WhatsApp"}
    </a>
  );
}

export function WhatsAppButtonSmall({
  product,
  className = "",
}: {
  product: Product;
  className?: string;
}) {
  const href = buildProductWhatsAppLink(product);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Consultar por WhatsApp"
      onClick={(e) => {
        e.stopPropagation();
        burst(e);
      }}
      className={`btn-pop relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-whatsapp text-xs font-semibold text-white hover:bg-whatsapp-dark h-10 w-10 sm:h-auto sm:w-auto sm:px-3 sm:py-2 ${className}`}
    >
      <WhatsAppIcon className="h-5 w-5 sm:h-3.5 sm:w-3.5" />
      <span className="hidden sm:inline">Consultar</span>
    </a>
  );
}

export default WhatsAppIcon;
