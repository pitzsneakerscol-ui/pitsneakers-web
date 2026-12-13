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

const shell = "theme-dark pl-root relative isolate min-h-screen overflow-hidden bg-paper text-ink";

/** La trivia es pública: cualquiera juega con el enlace, sin pase. Al final cada jugador deja su correo. */
export default async function TriviaPage() {
  if (!isDbConfigured()) {
    return (
      <div className={`${shell} flex items-center justify-center px-5`}>
        <p className="text-white/70">La trivia aún no está disponible.</p>
      </div>
    );
  }
  const player = await getPlayer();
  const state = await getState(player);
  const name = player ? await playerName(player.key) : null;
  return (
    <div className={shell}>
      <div className="pl-glow" aria-hidden="true" />
      <div className="pl-stripes" aria-hidden="true" />
      <header className="relative z-10 mx-auto flex max-w-3xl items-center justify-between gap-3 px-5 py-5">
        <span className="font-display text-2xl tracking-wide sm:text-3xl">PIT<span className="text-accent">SNEAKERS</span></span>
        <div className="flex items-center gap-3 text-xs text-white/60">
          {name ? <span className="max-w-[10rem] truncate">Juegas como {name}</span> : <span>Juega sin código</span>}
          {player?.pass ? (
            <form action={leaveAuction}>
              <button type="submit" className="rounded-full border border-white/20 px-4 py-2 font-semibold uppercase tracking-wider text-white/80 transition hover:border-white hover:text-white">Salir</button>
            </form>
          ) : null}
        </div>
      </header>
      <main className="relative z-10 mx-auto max-w-3xl px-5 pb-16">
        <TriviaPlayer initial={state} />
      </main>
    </div>
  );
}
