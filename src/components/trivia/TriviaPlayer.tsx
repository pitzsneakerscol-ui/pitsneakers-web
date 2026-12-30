"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { answerQuestion, enterName, leaveEmail } from "@/app/trivia/actions";
import { formatWhen } from "@/lib/auction-shared";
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

const inputCls = "w-full rounded-none border border-[#8a8a8a] bg-white px-4 py-3.5 text-base text-[#111] outline-none transition placeholder:text-[#757575] focus:border-[#111] focus:ring-1 focus:ring-[#111]";
const buttonCls = "w-full bg-[#111] px-7 py-4 text-xs font-bold uppercase tracking-[0.2em] text-white transition hover:bg-[#333] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111] disabled:opacity-60";
const titleCls = "text-balance text-[2rem] font-bold leading-[1.1] tracking-[-0.03em] sm:text-[2.5rem]";
const textCls = "mt-4 text-base leading-relaxed text-[#4a4a4a]";
const errorCls = "border-l-2 border-[#b3261e] bg-[#fdf1f0] px-4 py-3 text-sm text-[#8c1d18]";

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
    <form onSubmit={submit} className="mt-7 space-y-3">
      <p className="text-base leading-relaxed text-[#4a4a4a]">
        {played ? "Escribe tu correo para ver la lista de ganadores y saber si ganaste. Si ganaste, ahí mismo te llega tu código." : "Déjanos tu correo y te avisamos cuando sea la próxima."}
      </p>
      <label htmlFor="trivia-email" className="sr-only">Tu correo</label>
      <input id="trivia-email" name="email" type="email" required autoComplete="email" maxLength={120} placeholder="tu@correo.com" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} className="hidden" />
      {error && <p role="alert" className={errorCls}>{error}</p>}
      <button type="submit" disabled={busy} className={buttonCls}>
        {busy ? "Guardando…" : played ? "Ver los ganadores" : "Avisarme"}
      </button>
      <p className="text-xs leading-relaxed text-[#6f6f6f]">
        Al dejar tu correo aceptas recibir novedades y promociones de Pitsneakers; puedes darte de baja cuando quieras. Tratamos tus datos según nuestras{" "}
        <Link href="/politicas" className="text-[#111] underline underline-offset-2">políticas</Link>.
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
    <form onSubmit={submit} className="mt-7 space-y-3">
      <label htmlFor="trivia-name" className="block text-sm font-bold">Para jugar, escribe tu nombre</label>
      <input id="trivia-name" name="name" required autoComplete="given-name" minLength={2} maxLength={30} placeholder="Tu nombre" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      {error && <p role="alert" className={errorCls}>{error}</p>}
      <button type="submit" disabled={busy} className={buttonCls}>{busy ? "Guardando…" : "Entrar a jugar"}</button>
      <p className="text-xs leading-relaxed text-[#6f6f6f]">En la lista de ganadores tu nombre sale tapado (por ejemplo, Sa***).</p>
    </form>
  );
}

/** Las reglas y los premios de este juego, en filas como las del correo. */
function GameFacts({ g }: { g: NonNullable<TriviaState["game"]> }) {
  const rows: [string, string][] = [
    ["Preguntas", `${g.total}, de ${g.seconds} segundos`],
    [g.maxWinners === 1 ? "El mejor puntaje" : g.maxWinners > 0 ? `Los ${g.maxWinners} mejores puntajes` : "Los mejores puntajes", `${formatPrice(g.prize)} de crédito`],
    ...(g.perfectPrize > g.prize ? [[g.perfectCap === 1 ? `El más rápido en acertar las ${g.total}` : `Si aciertas las ${g.total}`, `${formatPrice(g.perfectPrize)} de crédito`] as [string, string]] : []),
  ];
  return (
    <>
      <dl className="mt-7 divide-y divide-[#ebebeb] border-y border-[#ebebeb]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 py-3.5 text-[15px]">
            <dt className="text-[#4a4a4a]">{k}</dt>
            <dd className="shrink-0 font-bold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-[#6f6f6f]">Si hay empate, gana quien respondió más rápido.</p>
    </>
  );
}

/** Trivia en vivo: la pantalla se mueve sola al ritmo del servidor (cuenta regresiva local, consulta solo en cada cambio de fase). */
export default function TriviaPlayer({ initial }: { initial: TriviaState }) {
  const [st, setSt] = useState<TriviaState>(initial);
  const [now, setNow] = useState(initial.now);
  const [picked, setPicked] = useState<number | null>(initial.mine);
  const [err, setErr] = useState<string | null>(null);
  const offset = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Si una consulta falla (se fue la señal un momento), se sube este número y se vuelve a intentar a los 2 segundos.
  const [retry, setRetry] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/trivia/estado", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as TriviaState;
      offset.current = data.now - Date.now();
      setSt(data);
      setPicked(data.mine);
    } catch {
      setRetry((n) => n + 1);
    }
  }, []);

  useEffect(() => {
    offset.current = initial.now - Date.now();
    const tick = setInterval(() => setNow(Date.now() + offset.current), 250);
    return () => clearInterval(tick);
  }, [initial.now]);

  useEffect(() => {
    if (retry === 0) return;
    const t = setTimeout(load, 2000 + Math.random() * 1000);
    return () => clearTimeout(t);
  }, [retry, load]);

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
      <>
        <h1 className={titleCls}>Aún no hay trivia</h1>
        <p className={textCls}>Vuelve pronto: aquí mismo aparece la próxima.</p>
      </>
    );
  }

  const left = st.until === null ? 0 : st.until - now;

  if (st.phase === "lobby") {
    return (
      <>
        <h1 className={titleCls}>{g.title}</h1>
        <div className="mt-6 bg-[#f5f5f5] px-5 py-6">
          <p className="text-sm text-[#4a4a4a]">Empieza en</p>
          <p className={`mt-1 whitespace-nowrap font-bold tracking-[-0.03em] tabular-nums ${left > 86_400_000 ? "text-[2.25rem] leading-tight sm:text-5xl" : "text-5xl sm:text-6xl"}`}>{clock(left)}</p>
          {left > 86_400_000 && st.until !== null ? <p className="mt-2 text-sm text-[#4a4a4a]">{formatWhen(st.until)}</p> : null}
        </div>
        {st.named ? (
          <p className={textCls}>Ya estás adentro. Deja esta pantalla abierta: la primera pregunta aparece sola. Al final dejas tu correo para ver la lista de ganadores.</p>
        ) : (
          <NameForm onDone={load} />
        )}
        <GameFacts g={g} />
      </>
    );
  }

  // Juego en curso y todavía sin nombre: primero el nombre (las preguntas siguen corriendo para todos).
  if (st.phase !== "ended" && !st.named) {
    return (
      <>
        <h1 className={titleCls}>La trivia ya empezó</h1>
        <p className={textCls}>Va la pregunta {st.index + 1} de {g.total}. Entra ya y responde las que quedan.</p>
        <NameForm onDone={load} />
      </>
    );
  }

  if (st.phase === "ended") {
    const r = st.result;
    return (
      <>
        <h1 className={titleCls}>{r?.winner ? "¡Ganaste!" : "Trivia terminada"}</h1>
        {r && (
          <>
            {(r.played || !r.needsEmail) && <p className={textCls}>Acertaste <strong className="text-[#111]">{r.correct}</strong> de {r.total}{r.rank ? ` · puesto ${r.rank}` : ""}.</p>}
            {r.needsEmail ? (
              <EmailForm played={r.played} onDone={load} />
            ) : r.winner && r.code ? (
              <div className="mt-6 bg-[#f5f5f5] px-5 py-6">
                <p className="text-sm text-[#4a4a4a]">Tu crédito de <strong className="text-[#111]">{formatPrice(r.amount ?? g.prize)}</strong></p>
                <p className="mt-1 break-all text-3xl font-bold tracking-[0.08em]">{r.code}</p>
                <p className="mt-3 text-sm leading-relaxed text-[#4a4a4a]">También te llegó por correo. Úsalo en <strong>Comprar ahora</strong> con el mismo correo.</p>
              </div>
            ) : (
              <p className={textCls}>{!r.played ? "No jugaste esta trivia." : r.correct >= r.required ? "Hiciste buen puntaje, pero otros jugadores fueron mejores o más rápidos." : `Para ganar había que acertar al menos ${r.required}.`} ¡Estate atento a la próxima!</p>
            )}
            {r.top.length > 0 && (
              <div className="mt-9">
                <h2 className="text-lg font-bold tracking-[-0.01em]">{r.top.some((t) => t.prize !== null) ? "Ganadores y mejores resultados" : "Mejores resultados"}</h2>
                <ol className="mt-3 divide-y divide-[#ebebeb] border-y border-[#ebebeb]">
                  {r.top.map((t, i) => (
                    <li key={i} className={`flex items-center justify-between gap-3 px-2 py-3 text-[15px] ${t.me ? "bg-[#f5f5f5]" : ""}`}>
                      <span className="min-w-0">
                        <span className="block truncate"><span className="mr-2 tabular-nums text-[#6f6f6f]">{i + 1}.</span>{t.who}{t.me ? <span className="ml-1 text-[#6f6f6f]">(tú)</span> : null}</span>
                        <span className="block text-xs tabular-nums text-[#6f6f6f]">{t.correct}/{r.total} · {t.seconds}s</span>
                      </span>
                      {t.prize !== null ? <strong className="shrink-0 whitespace-nowrap tabular-nums text-[#0a7f4b]">{formatPrice(t.prize)}</strong> : null}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
      </>
    );
  }

  const q = st.question;
  const open = st.phase === "open";
  const pct = open && st.until ? Math.max(0, Math.min(100, (left / (g.seconds * 1000)) * 100)) : 0;

  return (
    <>
      <div className="flex items-center justify-between text-sm tabular-nums text-[#4a4a4a]">
        <span>Pregunta <strong className="text-[#111]">{st.index + 1}</strong> de {g.total}</span>
        <span>Aciertos: <strong className="text-[#111]">{st.score}</strong></span>
      </div>
      <div className="mt-3 flex items-center gap-4">
        <div className="h-1.5 flex-1 overflow-hidden bg-[#ebebeb]" aria-hidden="true">
          <div className={`h-full transition-[width] duration-300 ease-linear ${left <= 5000 ? "bg-[#b3261e]" : "bg-[#111]"}`} style={{ width: `${open ? pct : 0}%` }} />
        </div>
        <span className={`w-10 text-right text-3xl font-bold tracking-[-0.03em] tabular-nums ${open && left <= 5000 ? "text-[#b3261e]" : ""}`}>{open ? Math.max(0, Math.ceil(left / 1000)) : ""}&nbsp;</span>
      </div>

      {q ? (
        <>
          <h1 className="mt-6 text-balance text-2xl font-bold leading-tight tracking-[-0.02em] sm:text-[1.75rem]">{q.text}</h1>
          <ul className="mt-6 grid gap-2.5">
            {q.options.map((o, i) => {
              const isMine = picked === i;
              const isRight = st.correct === i;
              const reveal = st.phase === "reveal";
              const cls = reveal
                ? isRight ? "border-[#0a7f4b] bg-[#eaf7f0]" : isMine ? "border-[#b3261e] bg-[#fdf1f0]" : "border-[#ebebeb] text-[#6f6f6f]"
                : isMine ? "border-[#111] bg-[#111] text-white" : picked !== null ? "border-[#ebebeb] text-[#6f6f6f]" : "border-[#c4c4c4] hover:border-[#111]";
              return (
                <li key={i}>
                  <button
                    type="button"
                    disabled={!open || picked !== null}
                    onClick={() => pick(i)}
                    className={`flex w-full items-center gap-4 border px-4 py-4 text-left text-base font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111] ${cls}`}
                  >
                    <span className="w-4 shrink-0 text-sm opacity-60">{LETTERS[i]}</span>
                    <span className="min-w-0 flex-1">{o}</span>
                    {reveal && (isRight || isMine) ? <span className={`shrink-0 text-xs ${isRight ? "text-[#0a7f4b]" : "text-[#b3261e]"}`}>{isRight ? "Correcta" : "Tu respuesta"}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-5 min-h-6 text-base text-[#4a4a4a]" role="status">
            {err ? <span className="text-[#b3261e]">{err}</span> : open ? (picked !== null ? "Respuesta enviada. Espera el resultado…" : "¡Elige rápido!") : picked === null ? "No alcanzaste a responder." : picked === st.correct ? <strong className="text-[#0a7f4b]">¡Correcto!</strong> : "Esta vez no. ¡Sigue!"}
          </p>
          <p className={`text-sm tabular-nums text-[#6f6f6f] ${open ? "invisible" : ""}`}>{st.index + 1 < g.total ? "Siguiente pregunta" : "Resultados"} en {Math.max(0, Math.ceil(left / 1000))}…</p>
        </>
      ) : (
        <p className={textCls}>Cargando la pregunta…</p>
      )}
    </>
  );
}
