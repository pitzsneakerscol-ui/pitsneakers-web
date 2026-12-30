"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { answerQuestion, enterName, leaveEmail } from "@/app/trivia/actions";
import { formatPrice } from "@/lib/format";
import { haptic } from "@/lib/native";
import type { TriviaState } from "@/lib/trivia-shared";

const LETTERS = ["A", "B", "C", "D"];

function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (d > 0) return `${d}d ${h}h ${pad(m)}m`;
  if (h > 0) return `${h}:${pad(m)}:${pad(sec)}`;
  return `${m}:${pad(sec)}`;
}

const inputCls = "w-full rounded-full border border-white/20 bg-white/10 px-5 py-3.5 text-base text-white outline-none backdrop-blur transition placeholder:text-white/40 focus:border-accent focus:ring-2 focus:ring-accent/30";
const buttonCls = "pl-cta w-full rounded-full bg-accent px-7 py-3.5 text-xs font-semibold uppercase tracking-wide text-white transition hover:brightness-110 disabled:opacity-60";

/** Al final, el invitado deja su correo para ver la lista de ganadores y si ganó. */
function EmailForm({ played, onDone }: { played: boolean; onDone: () => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await leaveEmail(email, website);
    if (r.ok) await onDone();
    else setError(r.error ?? "No pudimos guardar tu correo. Intenta de nuevo.");
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mx-auto mt-5 max-w-sm space-y-3 text-left">
      <p className="text-center text-sm text-white/80">
        {played ? "Escribe tu correo para ver la lista de ganadores y saber si ganaste. Si ganaste, ahí mismo te llega tu código." : "Déjanos tu correo y te avisamos cuando sea la próxima."}
      </p>
      <label htmlFor="trivia-email" className="sr-only">Tu correo</label>
      <input id="trivia-email" name="email" type="email" required autoComplete="email" maxLength={120} placeholder="tu@correo.com" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} className="hidden" />
      {error && <p role="alert" className="rounded-lg bg-accent/15 px-4 py-3 text-sm text-white">{error}</p>}
      <button type="submit" disabled={busy} className={buttonCls}>
        {busy ? "Guardando…" : played ? "Ver los ganadores" : "Avisarme"}
      </button>
      <p className="text-center text-[11px] leading-relaxed text-white/50">
        Al dejar tu correo aceptas recibir novedades y promociones de Pitsneakers; puedes darte de baja cuando quieras. Tratamos tus datos según nuestras{" "}
        <Link href="/politicas" className="underline underline-offset-2 hover:text-white">políticas</Link>.
      </p>
    </form>
  );
}

/** Antes de jugar, cada quien escribe su nombre: sale tapado en la lista final. */
function NameForm({ onDone }: { onDone: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await enterName(name);
    if (r.ok) await onDone();
    else setError(r.error ?? "No pudimos guardar tu nombre. Intenta de nuevo.");
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mx-auto mt-5 max-w-sm space-y-3 text-left">
      <label htmlFor="trivia-name" className="block text-center text-sm text-white/80">Para jugar, escribe tu nombre</label>
      <input id="trivia-name" name="name" required autoComplete="given-name" minLength={2} maxLength={30} placeholder="Tu nombre" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      {error && <p role="alert" className="rounded-lg bg-accent/15 px-4 py-3 text-sm text-white">{error}</p>}
      <button type="submit" disabled={busy} className={buttonCls}>{busy ? "Guardando…" : "Entrar a jugar"}</button>
      <p className="text-center text-[11px] leading-relaxed text-white/50">En la lista de ganadores tu nombre sale tapado (por ejemplo, Sa***).</p>
    </form>
  );
}

/** Cómo se reparten los premios de este juego, en una frase. */
function prizeText(g: NonNullable<TriviaState["game"]>): string {
  const who = g.maxWinners === 1 ? "El mejor puntaje gana" : g.maxWinners > 0 ? `Los ${g.maxWinners} mejores puntajes ganan` : "Los mejores puntajes ganan";
  const bonus = g.perfectPrize > g.prize ? (g.perfectCap === 1 ? ` El más rápido en acertar las ${g.total} se lleva ${formatPrice(g.perfectPrize)}.` : ` Quien acierte las ${g.total} se lleva ${formatPrice(g.perfectPrize)}.`) : "";
  return `${who} ${formatPrice(g.prize)} de crédito; si hay empate, gana quien respondió más rápido.${bonus}`;
}

/** Trivia en vivo: la pantalla se mueve sola al ritmo del servidor (cuenta regresiva local, consulta solo en cada cambio de fase). */
export default function TriviaPlayer({ initial }: { initial: TriviaState }) {
  const [st, setSt] = useState<TriviaState>(initial);
  const [now, setNow] = useState(initial.now);
  const [picked, setPicked] = useState<number | null>(initial.mine);
  const [err, setErr] = useState<string | null>(null);
  const offset = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/trivia/estado", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as TriviaState;
      offset.current = data.now - Date.now();
      setSt(data);
      setPicked(data.mine);
    } catch {
      /* sin red: se reintenta en el próximo cambio */
    }
  }, []);

  useEffect(() => {
    offset.current = initial.now - Date.now();
    const tick = setInterval(() => setNow(Date.now() + offset.current), 250);
    return () => clearInterval(tick);
  }, [initial.now]);

  // Siguiente consulta: justo cuando cambia la fase (con un poco de aleatoriedad para no pegarle todos al servidor a la vez).
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (st.until === null) return;
    // Con más de 24 días de espera el navegador dispararía el reloj de una vez, sin parar: como mucho se vuelve a consultar cada hora.
    const wait = Math.min(3_600_000, Math.max(300, st.until - (Date.now() + offset.current))) + 200 + Math.random() * 700;
    timer.current = setTimeout(load, wait);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [st, load]);

  async function pick(i: number) {
    if (!st.question || picked !== null) return;
    setPicked(i);
    setErr(null);
    haptic("light");
    const r = await answerQuestion(st.question.id, i);
    if (!r.ok) {
      setPicked(null);
      setErr(r.error ?? "No se pudo guardar tu respuesta.");
    }
  }

  const g = st.game;
  if (!g) {
    return (
      <div className="mx-auto mt-10 max-w-lg rounded-3xl border border-white/10 bg-white/5 p-8 text-center backdrop-blur">
        <p className="text-4xl" aria-hidden="true">🎮</p>
        <h1 className="mt-2 font-display text-4xl tracking-wide">Aún no hay trivia</h1>
        <p className="mt-2 text-white/70">Vuelve pronto: aquí mismo aparece la próxima.</p>
      </div>
    );
  }

  const left = st.until === null ? 0 : st.until - now;
  const card = "mx-auto max-w-2xl rounded-3xl border border-white/10 bg-white/5 p-6 text-center backdrop-blur sm:p-8";

  if (st.phase === "lobby") {
    return (
      <div className={`${card} mt-8`}>
        <span className="rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.25em] text-accent">🎮 Trivia en vivo</span>
        <h1 className="mt-4 font-display text-5xl leading-[1.02] tracking-wide sm:text-6xl">{g.title}</h1>
        <p className="mt-3 text-white/70">{g.total} preguntas · {g.seconds} segundos cada una. {prizeText(g)}</p>
        <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.25em] text-white/50">Empieza en</p>
        <p className="font-display text-7xl tracking-wide text-accent tabular-nums">{clock(left)}</p>
        {st.named ? (
          <>
            <p className="mt-4 text-sm text-white/60">Ya estás adentro. Deja esta pantalla abierta: la primera pregunta aparece sola.</p>
            <p className="mt-1 text-sm text-white/60">Al final dejas tu correo para ver la lista de ganadores.</p>
          </>
        ) : (
          <NameForm onDone={load} />
        )}
      </div>
    );
  }

  // Juego en curso y todavía sin nombre: primero el nombre (las preguntas siguen corriendo para todos).
  if (st.phase !== "ended" && !st.named) {
    return (
      <div className={`${card} mt-8`}>
        <span className="rounded-full border border-accent/40 bg-accent/10 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.25em] text-accent">🎮 Ya empezó</span>
        <h1 className="mt-4 font-display text-5xl leading-[1.02] tracking-wide sm:text-6xl">{g.title}</h1>
        <p className="mt-3 text-white/70">Va la pregunta {st.index + 1} de {g.total}. Entra ya y responde las que quedan.</p>
        <NameForm onDone={load} />
      </div>
    );
  }

  if (st.phase === "ended") {
    const r = st.result;
    return (
      <div className={`${card} mt-8`}>
        <p className="text-5xl" aria-hidden="true">{r?.winner ? "🏆" : "🎯"}</p>
        <h1 className="mt-2 font-display text-5xl tracking-wide">{r?.winner ? "¡Ganaste!" : "Trivia terminada"}</h1>
        {r && (
          <>
            {(r.played || !r.needsEmail) && <p className="mt-2 text-white/80">Acertaste <strong className="text-white">{r.correct}</strong> de {r.total}{r.rank ? ` · puesto ${r.rank}` : ""}.</p>}
            {r.needsEmail ? (
              <EmailForm played={r.played} onDone={load} />
            ) : r.winner && r.code ? (
              <div className="mx-auto mt-5 max-w-sm rounded-2xl border border-dashed border-accent bg-accent/10 p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-accent">Tu crédito de {formatPrice(r.amount ?? g.prize)}</p>
                <p className="mt-1 font-display text-3xl tracking-[0.15em] text-accent">{r.code}</p>
                <p className="mt-2 text-xs text-white/70">También te llegó por correo. Úsalo en <strong>Comprar ahora</strong> con el mismo correo.</p>
              </div>
            ) : (
              <p className="mt-3 text-sm text-white/60">{!r.played ? "No jugaste esta trivia." : r.correct >= r.required ? "Hiciste buen puntaje, pero otros jugadores fueron mejores o más rápidos." : `Para ganar había que acertar al menos ${r.required}.`} ¡Estate atento a la próxima!</p>
            )}
            {r.top.length > 0 && (
              <div className="mt-6 text-left">
                <p className="text-center text-[11px] font-semibold uppercase tracking-[0.25em] text-white/50">{r.top.some((t) => t.prize !== null) ? "Ganadores y mejores resultados" : "Mejores resultados"}</p>
                <ol className="mt-2 divide-y divide-white/10 rounded-2xl border border-white/10">
                  {r.top.map((t, i) => (
                    <li key={i} className={`flex items-center justify-between gap-3 px-4 py-2 text-sm ${t.me ? "bg-accent/10" : ""}`}>
                      <span className="min-w-0">
                        <span className="block truncate"><span className="mr-2 text-white/40">{i + 1}.</span>{t.who}{t.me ? <span className="ml-1 text-white/50">(tú)</span> : null}</span>
                        <span className="block text-xs text-white/50">{t.correct}/{r.total} · {t.seconds}s</span>
                      </span>
                      {t.prize !== null ? <strong className="shrink-0 whitespace-nowrap text-accent">🏆 {formatPrice(t.prize)}</strong> : null}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  const q = st.question;
  const open = st.phase === "open";
  const pct = open && st.until ? Math.max(0, Math.min(100, (left / (g.seconds * 1000)) * 100)) : 0;

  return (
    <div className={`${card} mt-6`}>
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60">
        <span>Pregunta {st.index + 1} de {g.total}</span>
        <span>Aciertos: {st.score}</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
        <div className="h-full rounded-full bg-accent transition-[width] duration-300 ease-linear" style={{ width: `${open ? pct : 0}%` }} />
      </div>
      {open && <p className="mt-2 font-display text-4xl tabular-nums text-accent">{Math.max(0, Math.ceil(left / 1000))}</p>}

      {q ? (
        <>
          <h1 className="mt-4 font-display text-3xl leading-tight tracking-wide sm:text-4xl">{q.text}</h1>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {q.options.map((o, i) => {
              const isMine = picked === i;
              const isRight = st.correct === i;
              const reveal = st.phase === "reveal";
              const cls = reveal
                ? isRight ? "border-emerald-400 bg-emerald-500/20" : isMine ? "border-accent bg-accent/20" : "border-white/10 opacity-60"
                : isMine ? "border-accent bg-accent/20" : "border-white/20 hover:border-white/50";
              return (
                <li key={i}>
                  <button
                    type="button"
                    disabled={!open || picked !== null}
                    onClick={() => pick(i)}
                    className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-4 text-left text-base font-semibold transition ${cls}`}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm">{LETTERS[i]}</span>
                    <span>{o}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 min-h-6 text-sm text-white/70" role="status">
            {err ? <span className="text-accent">{err}</span> : open ? (picked !== null ? "Respuesta enviada. Espera el resultado…" : "¡Elige rápido!") : picked === null ? "No alcanzaste a responder." : picked === st.correct ? "¡Correcto! 🎉" : "Esta vez no. ¡Sigue!"}
          </p>
          {!open && <p className="text-xs text-white/50">Siguiente pregunta en {Math.max(0, Math.ceil(left / 1000))}…</p>}
        </>
      ) : (
        <p className="mt-6 text-white/70">Cargando la pregunta…</p>
      )}
    </div>
  );
}
