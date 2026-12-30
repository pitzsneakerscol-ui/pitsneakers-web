import { getTodayQueue } from "@/lib/today";
import TodayBoard from "@/components/admin/TodayBoard";

/** "Hoy": lo que necesita atención del dueño, con enlace directo a cada cosa. Es lo primero del panel. */
export default async function TodayQueue() {
  const { sections, urgent, total } = await getTodayQueue();
  return (
    <section aria-labelledby="hoy-titulo">
      <h1 id="hoy-titulo" className="font-display text-4xl tracking-wide sm:text-5xl">Hoy</h1>
      <p className="mb-5 mt-1 text-muted">
        {total === 0 ? "Todo al día." : `Tienes ${total} ${total === 1 ? "cosa" : "cosas"} por hacer${urgent > 0 ? "; empieza por los números en rojo." : "."}`}
      </p>
      <TodayBoard sections={sections} />
    </section>
  );
}
