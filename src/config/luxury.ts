/**
 * Sección de Lujo (/lujo).
 * VELADA = true  → en pitsneakers.com la sección muestra "Acceso privado" y sus piezas (LUX-…) no salen en ningún lado.
 * VELADA = false → la sección queda abierta con sus piezas.
 * En la vista de prueba del computador siempre se ve abierta, para revisar las piezas antes de abrirla al público.
 */
const VELADA = true;

export const luxuryConfig = {
  locked: VELADA && process.env.NODE_ENV === "production",
};
