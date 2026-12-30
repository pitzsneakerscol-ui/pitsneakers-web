import type { Metadata } from "next";
import TriviaPlayer from "@/components/trivia/TriviaPlayer";
import { leaveAuction } from "@/app/subasta/actions";
import { isDbConfigured } from "@/lib/db";
import { getState, playerName } from "@/lib/trivia";
import { getPlayer } from "@/lib/trivia-player";

export const metadata: Metadata = {
  title: "Trivia en vivo",
  description: "Juega la trivia en vivo de Pitsneakers y gana crédito para tu compra. Sin código ni registro.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

// Mismo diseño de los correos (grilla): tarjeta blanca sobre gris, letra Helvetica, líneas finas y botón negro.
const shell = "min-h-screen bg-[#f1f1f1] px-3 py-4 font-[Helvetica_Neue,Helvetica,Arial,sans-serif] text-[#111] [color-scheme:light] sm:py-8";

/** La trivia es pública: cualquiera juega con el enlace, sin pase. Al final cada jugador deja su correo. */
export default async function TriviaPage() {
  if (!isDbConfigured()) {
    return (
      <div className={`${shell} flex items-center justify-center px-5`}>
        <p className="text-[#4a4a4a]">La trivia aún no está disponible.</p>
      </div>
    );
  }
  const player = await getPlayer();
  const state = await getState(player);
  const name = player ? await playerName(player.key) : null;
  return (
    <div className={shell}>
      <div className="mx-auto max-w-[600px] overflow-hidden rounded-md bg-white">
        <header className="border-b border-[#ebebeb] px-5 py-7 text-center">
          <p className="text-xl font-bold tracking-[0.3em] [margin-right:-0.3em]">PITSNEAKERS</p>
          <p className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.25em] text-[#6f6f6f]">Trivia en vivo</p>
        </header>
        <main className="px-5 py-8 sm:px-10 sm:py-10">
          <TriviaPlayer initial={state} />
        </main>
        <footer className="border-t border-[#ebebeb] px-5 py-6 text-center text-xs text-[#6f6f6f]">
          <p>{name ? `Juegas como ${name}` : "Bogotá, Colombia · Sneakers y streetwear verificados par a par"}</p>
          {player?.pass ? (
            <form action={leaveAuction} className="mt-2">
              <button type="submit" className="px-3 py-2 text-[#111] underline underline-offset-4">Salir</button>
            </form>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
