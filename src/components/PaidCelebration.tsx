"use client";

import { useEffect, useRef } from "react";
import { burstConfetti } from "@/lib/confetti";

/** Colores de la marca: sobrio, sin arcoíris. */
const COLORS = ["#c84028", "#d6a94a", "#059669", "#8a857c", "#c84028", "#e9c46a"];

/**
 * Pago recibido: un visto bueno que se dibuja solo y, la primera vez que se ve ese pedido, un estallido corto de confeti.
 * Solo se usa cuando el pedido ya está pagado. Con "reducir movimiento" queda el visto bueno quieto y sin confeti.
 */
export default function PaidCelebration({ onceKey }: { onceKey: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(onceKey) === "1";
    } catch {
      // Sin almacenamiento (ventana privada): se celebra igual.
    }
    if (seen) return;
    const id = setTimeout(() => {
      try {
        sessionStorage.setItem(onceKey, "1");
      } catch {
        // Nada que guardar.
      }
      burstConfetti(host.current, 36, COLORS);
    }, 1000);
    return () => clearTimeout(id);
  }, [onceKey]);

  return (
    <div ref={host} className="relative mx-auto h-20 w-20" aria-hidden="true">
      <svg viewBox="0 0 80 80" className="paid-check h-20 w-20">
        <circle className="paid-ring" cx="40" cy="40" r="36" pathLength={1} transform="rotate(-90 40 40)" />
        <path className="paid-tick" d="M25 41.5 35.5 52 56 30" pathLength={1} />
      </svg>
    </div>
  );
}
