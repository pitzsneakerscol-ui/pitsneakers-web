/**
 * Vista limpia del catálogo y de la ficha: fondo parejo, una sola letra (Inter) y botones negros, como los correos y la trivia.
 * Los títulos usan `font-display` (Anton); dentro de este contenedor esa letra pasa a ser la misma del resto.
 */
export const cleanLook =
  "bg-paper-raised [--font-anton:var(--font-inter)] [&_.font-display]:font-bold [&_.font-display]:tracking-tight";

/** Fondo de las fotos: el mismo gris claro en tarjetas y ficha, de día y en modo noche. */
export const photoTile = "bg-[#f4f4f4]";

const btn = "inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 py-4 text-sm font-semibold transition disabled:opacity-60";
export const buyBtn = `${btn} bg-ink text-white hover:bg-[#333]`;
export const offerBtn = `${btn} border border-ink/30 text-ink hover:border-ink`;
