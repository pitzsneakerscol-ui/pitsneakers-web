"use client";

import { useActionState, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { registerSale } from "@/app/admin/pedidos/nuevo/actions";
import { flipModelPhoto, uploadModelPhoto } from "@/app/admin/catalogo/actions";
import { MESSAGE_TYPES, SALE_CHANNELS, type SaleCopy, type SaleProduct, type SaleState } from "@/lib/sale-shared";
import { CARRIERS, DIRECT_CARRIER } from "@/lib/fulfillment-shared";
import { DEPARTMENTS } from "@/lib/shipping-shared";
import { parsePastedBuyer } from "@/lib/paste-buyer";
import { formatPrice } from "@/lib/format";
import { shrinkModelPhoto } from "@/lib/shrink-image";
import { btnGhost, btnPrimary, cardCls, inputCls, labelCls, selectAutoCls, submitWith } from "@/components/reseller/ui";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const digits = (s: string) => s.replace(/\D/g, "");

const tabCls = (on: boolean) =>
  `rounded-full px-4 py-2 text-xs font-semibold uppercase tracking-wide transition ${on ? "bg-ink text-white" : "bg-paper text-muted ring-1 ring-line hover:text-ink"}`;

/**
 * Pedido de una venta cerrada por WhatsApp o Instagram: el par (del catálogo, o uno que no está en la página con su foto),
 * el cliente, el canal y el paso en el que va. El pedido queda en la lista con el mismo proceso de los que se pagan en la web.
 */
/** Campos del formulario que se llenan al copiar un pedido anterior (el nombre del campo es el mismo en los dos lados). */
const COPY_FIELDS = ["name", "email", "phone", "document", "department", "city", "address", "complement", "postal", "notes"] as const;

export default function SaleForm({ products, previous = [], startRef = "", startEncargo = false }: { products: SaleProduct[]; previous?: SaleCopy[]; startRef?: string; startEncargo?: boolean }) {
  // Pedido anterior del que se copian el cliente y el envío. Con el enlace "Crear otro pedido con estos datos" llega ya elegido.
  const start = previous.find((p) => p.ref === startRef);
  const formRef = useRef<HTMLFormElement>(null);
  const [copiedRef, setCopiedRef] = useState(start?.ref ?? "");

  function copyFrom(ref: string) {
    setCopiedRef(ref);
    const src = previous.find((p) => p.ref === ref);
    const form = formRef.current;
    if (!src || !form) return;
    for (const k of COPY_FIELDS) {
      const el = form.elements.namedItem(k);
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) el.value = src[k];
    }
  }

  // Datos del cliente pegados del chat: se reparten solos en los campos del cliente y del envío.
  const [pasted, setPasted] = useState("");
  const [pasteNote, setPasteNote] = useState<{ ok: string[]; missing: string[]; extra: string } | null>(null);

  function fillFromPaste() {
    const form = formRef.current;
    if (!form || !pasted.trim()) return;
    const d = parsePastedBuyer(pasted);
    const extra = d.sobrante.join(" · ");
    const values: Record<(typeof COPY_FIELDS)[number], string> = { ...d, notes: [d.notes, extra].filter(Boolean).join(" · ").slice(0, 200) };
    const labels: Record<(typeof COPY_FIELDS)[number], string> = { name: "nombre", email: "correo", phone: "celular", document: "cédula", department: "departamento", city: "ciudad", address: "dirección", complement: "barrio o apto", postal: "código postal", notes: "indicaciones" };
    const ok: string[] = [];
    for (const k of COPY_FIELDS) {
      const el = form.elements.namedItem(k);
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) || !values[k]) continue;
      el.value = values[k];
      ok.push(labels[k]);
    }
    setCopiedRef("");
    setPasteNote({ ok, missing: (["name", "phone", "department", "city", "address"] as const).filter((k) => !values[k]).map((k) => labels[k]), extra });
  }

  const [state, action, pending] = useActionState<SaleState, FormData>(registerSale, {});
  const [mode, setMode] = useState<"catalogo" | "nuevo">("catalogo");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<SaleProduct | null>(null);
  const [size, setSize] = useState("");
  const [price, setPrice] = useState("");
  // Hoja de ventas: de quién es el par. Vacío = todavía no se eligió (hay que elegir para crear el pedido).
  const [seller, setSeller] = useState<"" | "casa" | "vendedor" | "revendedor">("");
  const [ownerPayout, setOwnerPayout] = useState("");
  const [type, setType] = useState<string>("confirmada");
  // Encargo: el par se pide con un abono y el restante se cobra cuando llega a Colombia.
  const [encargo, setEncargo] = useState(startEncargo);
  const [deposit, setDeposit] = useState("");
  // Lo de siempre con un vendedor: el precio de la venta menos $50.000 de comisión y $20.000 de envío.
  const suggestedPayout = Math.max(0, (Number(price.replace(/\D/g, "")) || 0) - 70_000);
  const [carrier, setCarrier] = useState("");

  // Par que no está en la página: su foto se prepara igual que las del catálogo.
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState("tenis");
  const [photo, setPhoto] = useState("");
  const [photoNote, setPhotoNote] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [busy, startPhoto] = useTransition();

  const results = useMemo(() => {
    const tokens = norm(query).split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    return products.filter((p) => tokens.every((t) => norm(`${p.brand} ${p.name} ${p.colorway}`).includes(t))).slice(0, 8);
  }, [products, query]);

  function choose(p: SaleProduct) {
    setPicked(p);
    setSize(p.sizes.length === 1 ? p.sizes[0] : "");
    setPrice(String(p.price));
    setQuery("");
  }

  function switchMode(next: "catalogo" | "nuevo") {
    if (next === mode) return;
    setMode(next);
    setSize("");
    setPrice(next === "catalogo" && picked ? String(picked.price) : "");
    if (next === "nuevo" && seller === "revendedor") setSeller("");
  }

  // Antes de crear el pedido avisa qué le falta a la hoja de ventas. Se puede seguir sin esos datos: quedan vacíos en la hoja.
  function askSheetData(e: FormEvent<HTMLFormElement>) {
    const fd = new FormData(e.currentTarget);
    const has = (k: string) => String(fd.get(k) ?? "").trim() !== "";
    const missing = [!has("phone") && "el celular del cliente", !has("document") && "la cédula del cliente", !has("city") && "la ciudad", seller === "vendedor" && !has("ownerPhone") && "el celular del vendedor", seller === "vendedor" && !has("ownerDocument") && "la cédula del vendedor"].filter(Boolean);
    if (seller && missing.length > 0 && !window.confirm(`Para la hoja de ventas falta: ${missing.join(", ")}.\n\nAceptar: crear el pedido así (esas casillas quedan vacías en la hoja).\nCancelar: volver a escribirlos.`)) {
      e.preventDefault();
      return;
    }
    submitWith(action)(e);
  }

  const sendPhoto = (file: File) =>
    startPhoto(async () => {
      setPhotoError("");
      // Se reduce en el navegador: las fotos del celular pesan varios megas.
      const small = await shrinkModelPhoto(file);
      if (!small) {
        setPhotoError("No se pudo leer esa foto. Prueba con otra (JPG, PNG o WebP).");
        return;
      }
      const fd = new FormData();
      fd.set("photo", small);
      fd.set("kind", kind);
      const res = await uploadModelPhoto(fd);
      if (!res.ok) {
        setPhotoError(res.error);
        return;
      }
      setPhoto(res.name);
      setPhotoNote(res.background === "conservado" ? "No pude quitarle el fondo: queda mejor con una foto de fondo liso." : res.flipped ? "Miraba a la izquierda y la volteé." : "");
    });

  const flipPhoto = () =>
    startPhoto(async () => {
      if (!photo) return;
      const res = await flipModelPhoto(photo);
      if (res.ok) setPhoto(res.name);
      else setPhotoError(res.error);
    });

  const ready = mode === "catalogo" ? Boolean(picked) : Boolean(photo);
  const priceNumber = Number(digits(price));
  const depositNumber = Number(digits(deposit));

  return (
    <form ref={formRef} onSubmit={askSheetData} className="space-y-6">
      {state.error ? <p role="alert" className="rounded-xl bg-accent/10 px-4 py-3 text-sm font-semibold text-accent">{state.error}</p> : null}

      <section className={`${cardCls} space-y-3 p-4 sm:p-5`}>
        <h2 className="text-sm font-semibold uppercase tracking-wider">¿Qué vas a crear?</h2>
        <input type="hidden" name="encargo" value={encargo ? "1" : ""} />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setEncargo(false)} aria-pressed={!encargo} className={tabCls(!encargo)}>Venta normal</button>
          <button type="button" onClick={() => { setEncargo(true); if (seller === "revendedor") setSeller(""); }} aria-pressed={encargo} className={tabCls(encargo)}>Encargo (con abono)</button>
        </div>
        <p className="text-xs text-muted">{encargo ? "El cliente abona ahora y paga el restante cuando su par ya esté en Colombia. Si el par no está en la página, elige abajo “No está en la página” y sube una foto." : "El cliente ya pagó el par completo."}</p>
      </section>

      <section className={`${cardCls} space-y-3 p-4 sm:p-5`}>
        <h2 className="text-sm font-semibold uppercase tracking-wider">Pega los datos del cliente</h2>
        <p className="text-xs text-muted">Copia del chat lo que te mandó (nombre, cédula, celular, dirección, ciudad, correo…) y pégalo aquí tal cual. Se reparte solo en los campos de abajo: a ti solo te queda elegir el par y la talla.</p>
        <textarea
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          rows={6}
          maxLength={2000}
          placeholder={"Nombre: Juan Pérez\nCédula: 1020345678\nCelular: 3105551234\nDirección: Cra 43A # 10-20 apto 502\nCiudad: Medellín\nCorreo: juan@gmail.com"}
          aria-label="Datos del cliente pegados del chat"
          className={`${inputCls} min-h-32 font-mono text-[13px]`}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={fillFromPaste} disabled={!pasted.trim()} className={btnPrimary}>Llenar el pedido con estos datos</button>
          {pasted ? <button type="button" onClick={() => { setPasted(""); setPasteNote(null); }} className="text-xs font-semibold uppercase tracking-wide text-muted underline">Borrar</button> : null}
        </div>
        {pasteNote ? (
          <div role="status" className="rounded-lg bg-paper px-3 py-2 text-xs">
            {pasteNote.ok.length > 0 ? <p><strong>Llené:</strong> {pasteNote.ok.join(", ")}. Revísalos abajo antes de crear el pedido.</p> : <p><strong>No reconocí ningún dato.</strong> Pégalos con un dato por renglón.</p>}
            {pasteNote.missing.length > 0 ? <p className="mt-1 text-accent"><strong>Faltó:</strong> {pasteNote.missing.join(", ")}. Escríbelo a mano abajo o pídeselo al cliente.</p> : null}
            {pasteNote.extra ? <p className="mt-1 text-muted">Lo que no supe dónde iba quedó en “Indicaciones de entrega”: {pasteNote.extra}</p> : null}
          </div>
        ) : null}
      </section>

      <section className={`${cardCls} space-y-4 p-4 sm:p-5`}>
        <h2 className="text-sm font-semibold uppercase tracking-wider">1 · El par que compró</h2>
        <input type="hidden" name="mode" value={mode} />
        <input type="hidden" name="productId" value={picked?.id ?? ""} />
        <input type="hidden" name="photo" value={photo} />

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => switchMode("catalogo")} aria-pressed={mode === "catalogo"} className={tabCls(mode === "catalogo")}>Está en la página</button>
          <button type="button" onClick={() => switchMode("nuevo")} aria-pressed={mode === "nuevo"} className={tabCls(mode === "nuevo")}>No está en la página</button>
        </div>

        {mode === "catalogo" ? (
          picked ? (
            <div className="flex items-center gap-4 rounded-lg border border-line p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {picked.image ? <img src={picked.image} alt="" className="h-24 w-24 rounded-lg bg-paper object-cover" /> : null}
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">{picked.name}</p>
                <p className="text-muted">{[picked.brand, picked.colorway].filter(Boolean).join(" · ")}</p>
                <p className="mt-1"><span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Estado </span>{picked.condition}</p>
                <p><span className="text-[11px] font-semibold uppercase tracking-wider text-muted">En la página </span>{formatPrice(picked.price)}</p>
              </div>
              <button type="button" onClick={() => setPicked(null)} className="text-xs font-semibold uppercase tracking-wide text-muted underline">Cambiar</button>
            </div>
          ) : (
            <div>
              <label className={labelCls} htmlFor="q">Busca por marca, modelo o color</label>
              <input id="q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ej. jordan 4 military" autoComplete="off" className={inputCls} />
              <p className="mt-1 text-xs text-muted">El pedido sale con la foto que ese par tiene en el catálogo.</p>
              {query.trim() && results.length === 0 ? <p className="mt-2 text-sm text-muted">No hay pares con eso en el catálogo. Si no está en la página, cámbiate a “No está en la página” y sube su foto.</p> : null}
              {results.length > 0 ? (
                <ul className="mt-2 divide-y divide-line overflow-hidden rounded-lg border border-line">
                  {results.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => choose(p)} className="flex w-full items-center gap-3 bg-paper-raised p-2.5 text-left transition hover:bg-paper">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {p.image ? <img src={p.image} alt="" className="h-12 w-12 rounded-md bg-paper object-cover" /> : <span className="h-12 w-12 rounded-md bg-paper" />}
                        <span className="min-w-0 flex-1 text-sm">
                          <span className="block truncate font-semibold">{p.name}</span>
                          <span className="block truncate text-xs text-muted">{[p.brand, p.colorway, p.condition].filter(Boolean).join(" · ")}</span>
                        </span>
                        <span className="text-sm font-semibold">{formatPrice(p.price)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_1fr]">
            <div>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) sendPhoto(f);
                }}
              />
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/products/${photo}`} alt="Foto preparada del par" className="aspect-square w-full rounded-lg border border-line bg-paper-raised object-contain" />
              ) : (
                <button type="button" onClick={() => fileInput.current?.click()} disabled={busy} className="flex aspect-square w-full items-center justify-center rounded-lg border border-dashed border-line bg-paper px-4 text-center text-xs font-semibold uppercase tracking-wide text-muted transition hover:border-ink hover:text-ink">
                  {busy ? "Preparando la foto…" : "Elegir la foto del par"}
                </button>
              )}
              {photo ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={flipPhoto} disabled={busy} className={`${btnGhost} !px-3 !py-1.5`}>{busy ? "Un momento…" : "Voltear"}</button>
                  <button type="button" onClick={() => fileInput.current?.click()} disabled={busy} className={`${btnGhost} !px-3 !py-1.5`}>Otra foto</button>
                </div>
              ) : null}
              {photoNote ? <p className="mt-2 text-xs text-muted">{photoNote}</p> : null}
              {photoError ? <p role="alert" className="mt-2 text-xs text-red-600">{photoError}</p> : null}
            </div>
            <div className="min-w-0 space-y-3">
              <p className="text-xs text-muted">Para un par que vendiste por fuera y no está publicado. La foto queda solo en este pedido (el cliente la ve en su seguimiento y en los correos): no se crea nada en el catálogo.</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_2fr]">
                <div><label className={labelCls} htmlFor="brand">Marca</label><input id="brand" name="brand" maxLength={60} autoComplete="off" placeholder="Nike" className={inputCls} required /></div>
                <div><label className={labelCls} htmlFor="pname">Nombre del par</label><input id="pname" name="pname" minLength={3} maxLength={120} autoComplete="off" placeholder="Dunk Low Panda" className={inputCls} required /></div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls} htmlFor="condition">Estado</label>
                  <select id="condition" name="condition" defaultValue="nuevo" className={`${selectAutoCls} w-full`}>
                    <option value="nuevo">Nuevo</option>
                    <option value="usado">Usado</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="kind">Tipo (para preparar la foto)</label>
                  <select id="kind" value={kind} onChange={(e) => setKind(e.target.value)} className={`${selectAutoCls} w-full`}>
                    <option value="tenis">Tenis</option>
                    <option value="ropa">Ropa o accesorio</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {ready ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="size">Talla</label>
              <input id="size" name="size" value={size} onChange={(e) => setSize(e.target.value)} list="sale-sizes" maxLength={20} autoComplete="off" placeholder="Ej. 9.5, 42, M" className={inputCls} required />
              <datalist id="sale-sizes">{mode === "catalogo" && picked ? picked.sizes.map((s) => <option key={s} value={s} />) : null}</datalist>
              <p className="mt-1 text-xs text-muted">{mode === "catalogo" && picked && picked.sizes.length > 0 ? `En la página: ${picked.sizes.join(", ")}. ` : ""}Escribe la que compró el cliente.</p>
            </div>
            <div>
              <label className={labelCls} htmlFor="price">{encargo ? "Precio total del par" : "Precio de la venta"}</label>
              <input id="price" name="price" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="750000" className={inputCls} required />
              <p className="mt-1 text-xs text-muted">{priceNumber > 0 ? `${formatPrice(priceNumber)}. ` : ""}{encargo ? "Sale en los correos del encargo, con el abono y el restante. También es el valor declarado de la guía." : "No sale en los correos del cliente; queda en el pedido y es el valor declarado de la guía."}</p>
            </div>
            {encargo ? (
              <div className="sm:col-span-2">
                <label className={labelCls} htmlFor="deposit">¿Cuánto abonó?</label>
                <input id="deposit" name="deposit" value={deposit} onChange={(e) => setDeposit(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="400000" className={inputCls} required />
                <p className="mt-1 text-xs text-muted">
                  {depositNumber > 0 && priceNumber > 0
                    ? depositNumber > priceNumber
                      ? "El abono no puede ser más que el precio."
                      : `Abona ${formatPrice(depositNumber)} y le queda un restante de ${formatPrice(priceNumber - depositNumber)}.`
                    : "Lo que el cliente ya te pagó para pedir el par."}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        {mode === "nuevo" || picked ? (
          <fieldset className="rounded-lg border border-line p-3">
            <legend className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted">¿De quién es el par? (va a la hoja de ventas)</legend>
            <input type="hidden" name="seller" value={seller} />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setSeller("casa")} aria-pressed={seller === "casa"} className={tabCls(seller === "casa")}>De la casa</button>
              <button type="button" onClick={() => setSeller("vendedor")} aria-pressed={seller === "vendedor"} className={tabCls(seller === "vendedor")}>De un vendedor (escribo sus datos)</button>
              {mode === "catalogo" && !encargo ? <button type="button" onClick={() => setSeller("revendedor")} aria-pressed={seller === "revendedor"} className={tabCls(seller === "revendedor")}>Del revendedor que lo publicó</button> : null}
            </div>
            <p className="mt-2 text-xs text-muted">
              {seller === "casa"
                ? "El par es de Pitsneakers: en la hoja sale a nombre de la casa y no se le debe pago a nadie."
                : seller === "vendedor"
                  ? "Escribe los datos del dueño del par y cuánto le consignas. Salen en la hoja de ventas tal cual; en el panel el pedido queda solo tuyo."
                  : seller === "revendedor"
                    ? "Si ese par está a nombre de un revendedor, el pedido queda a su nombre: lo confirmas y le pagas desde la lista de pedidos, y la hoja toma sus datos del panel."
                    : "Elige una opción: con eso la hoja de ventas sabe a quién hay que consignarle."}
            </p>
            {seller === "vendedor" ? (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div><label className={labelCls} htmlFor="ownerName">Nombre completo del vendedor</label><input id="ownerName" name="ownerName" maxLength={80} autoComplete="off" className={inputCls} required /></div>
                <div><label className={labelCls} htmlFor="ownerPhone">Celular del vendedor</label><input id="ownerPhone" name="ownerPhone" inputMode="tel" autoComplete="off" placeholder="3001234567" className={inputCls} /></div>
                <div><label className={labelCls} htmlFor="ownerDocument">Cédula del vendedor</label><input id="ownerDocument" name="ownerDocument" inputMode="numeric" maxLength={14} autoComplete="off" className={inputCls} /></div>
                <div>
                  <label className={labelCls} htmlFor="ownerPayout">¿Cuánto se le consigna?</label>
                  <input id="ownerPayout" name="ownerPayout" value={ownerPayout} onChange={(e) => setOwnerPayout(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="680000" className={inputCls} required />
                  {suggestedPayout > 0 && String(suggestedPayout) !== ownerPayout.replace(/\D/g, "") ? (
                    <button type="button" onClick={() => setOwnerPayout(String(suggestedPayout))} className="mt-1 text-[11px] font-semibold underline">Usar {formatPrice(suggestedPayout)} (el precio menos $70.000)</button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </fieldset>
        ) : null}
      </section>

      <section className={`${cardCls} space-y-4 p-4 sm:p-5`}>
        <h2 className="text-sm font-semibold uppercase tracking-wider">2 · El cliente y el paso del pedido</h2>
        {previous.length > 0 ? (
          <div className="rounded-lg border border-line bg-paper p-3">
            <label className={labelCls} htmlFor="copy-from">¿Ya le habías enviado? Copia sus datos de otro pedido (opcional)</label>
            <select id="copy-from" value={copiedRef} onChange={(e) => copyFrom(e.target.value)} className={`${selectAutoCls} w-full`}>
              <option value="">— Escribirlos a mano —</option>
              {previous.map((p) => (
                <option key={p.ref} value={p.ref}>{[p.name, p.city, p.address].filter(Boolean).join(" · ")} ({p.ref})</option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-muted">
              {copiedRef
                ? `Copié el nombre, el correo, el celular y la dirección de ${copiedRef}. Revísalos abajo y cambia lo que haga falta: el pedido nuevo es aparte y el otro no se toca.`
                : "Llena solo el nombre, el correo, el celular y la dirección de entrega con los de ese pedido. El par, el precio y el paso los pones tú."}
            </p>
          </div>
        ) : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="channel">¿Por dónde fue la venta?</label>
            <select id="channel" name="channel" defaultValue={SALE_CHANNELS[0]} className={`${selectAutoCls} w-full`}>
              {SALE_CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div><label className={labelCls} htmlFor="name">Nombre del cliente</label><input id="name" name="name" defaultValue={start?.name ?? ""} autoComplete="off" className={inputCls} required /></div>
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="email">Correo (opcional)</label>
            <input id="email" name="email" type="email" defaultValue={start?.email ?? ""} autoComplete="off" className={inputCls} />
            <p className="mt-1 text-[11px] text-muted">Con correo, le llega el aviso del paso que elijas y los siguientes. Sin correo, el pedido se crea igual y le pasas el enlace de seguimiento por el chat.</p>
          </div>
          {encargo ? (
            <p className="rounded-lg bg-paper px-3 py-2 text-xs text-muted sm:col-span-2">El encargo arranca en “Encargo confirmado”. Si pusiste el correo, al crearlo le llega la confirmación con el precio, el abono y el restante.</p>
          ) : (
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="type">¿En qué paso va?</label>
            <select id="type" name="type" value={type} onChange={(e) => setType(e.target.value)} className={`${selectAutoCls} w-full`}>
              {MESSAGE_TYPES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <p className="mt-1 text-[11px] text-muted">El pedido arranca en ese paso. La verificación, las fotos de recepción, el despacho y la entrega los sigues marcando desde la lista de pedidos.</p>
          </div>
          )}
          {!encargo && (type === "despachado" || type === "entregado") ? (
            <>
              <div>
                <label className={labelCls} htmlFor="carrier">Transportadora (la pones tú)</label>
                <select id="carrier" name="carrier" value={carrier} onChange={(e) => setCarrier(e.target.value)} className={`${selectAutoCls} w-full`} required={type === "despachado"}>
                  <option value="">{type === "despachado" ? "Elige" : "— (opcional)"}</option>
                  {CARRIERS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {carrier !== DIRECT_CARRIER ? (
                <div><label className={labelCls} htmlFor="tracking">Número de guía (a mano)</label><input id="tracking" name="tracking" autoComplete="off" className={inputCls} required={type === "despachado"} /></div>
              ) : null}
            </>
          ) : null}
          <div className="sm:col-span-2">
            <label className={labelCls} htmlFor="adref">¿Llegó por un anuncio? (opcional)</label>
            <input id="adref" name="adref" autoComplete="off" maxLength={60} placeholder="Ej: regalo abuela" className={inputCls} />
            <p className="mt-1 text-[11px] text-muted">Si su primer mensaje traía “(Ref. anuncio: …)”, escribe aquí lo que dice después de los dos puntos. Así la venta cuenta para ese anuncio en la lista de pedidos.</p>
          </div>
        </div>
      </section>

      <section className={`${cardCls} space-y-4 p-4 sm:p-5`}>
        <h2 className="text-sm font-semibold uppercase tracking-wider">3 · Datos de envío</h2>
        <p className="text-xs text-muted">Déjalos de una vez y el pedido queda listo para la guía: en la lista te sale el botón <strong>Generar guía</strong> de Skydropx y la compras cuando quieras, sin volver a escribir nada. Si todavía no los tienes, déjalos vacíos: el pedido se crea igual y los agregas después desde la lista. El celular, la cédula y la ciudad también salen en la hoja de ventas: si el cliente recoge el par, escribe al menos esos tres.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div><label className={labelCls} htmlFor="phone">Celular de quien recibe</label><input id="phone" name="phone" defaultValue={start?.phone ?? ""} inputMode="tel" autoComplete="off" placeholder="3001234567" className={inputCls} /></div>
          <div><label className={labelCls} htmlFor="document">Cédula del cliente (va a la hoja de ventas)</label><input id="document" name="document" defaultValue={start?.document ?? ""} inputMode="numeric" autoComplete="off" maxLength={14} className={inputCls} /></div>
          <div>
            <label className={labelCls} htmlFor="department">Departamento</label>
            <select id="department" name="department" defaultValue={start?.department ?? ""} className={`${selectAutoCls} w-full`}>
              <option value="">—</option>
              {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div><label className={labelCls} htmlFor="city">Ciudad o municipio</label><input id="city" name="city" defaultValue={start?.city ?? ""} autoComplete="off" maxLength={60} className={inputCls} /></div>
          <div className="sm:col-span-2"><label className={labelCls} htmlFor="address">Dirección</label><input id="address" name="address" defaultValue={start?.address ?? ""} autoComplete="off" maxLength={120} placeholder="Calle 10 # 20-30" className={inputCls} /></div>
          <div><label className={labelCls} htmlFor="complement">Barrio, apto o torre (opcional)</label><input id="complement" name="complement" defaultValue={start?.complement ?? ""} autoComplete="off" maxLength={80} className={inputCls} /></div>
          <div>
            <label className={labelCls} htmlFor="postal">Código postal (opcional)</label>
            <input id="postal" name="postal" defaultValue={start?.postal ?? ""} inputMode="numeric" autoComplete="off" maxLength={6} placeholder="6 números" className={inputCls} />
            <p className="mt-1 text-[11px] text-muted">Si lo dejas vacío, te lo pide al generar la guía.</p>
          </div>
          <div className="sm:col-span-2"><label className={labelCls} htmlFor="notes">Indicaciones de entrega (opcional)</label><input id="notes" name="notes" defaultValue={start?.notes ?? ""} autoComplete="off" maxLength={200} placeholder="Ej. Portería, recibe la mamá, horario de oficina" className={inputCls} /></div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending || busy || !ready} className={btnPrimary}>{pending ? "Creando…" : encargo ? "Crear el encargo" : "Crear el pedido"}</button>
        {state.error ? <p role="alert" className="basis-full rounded-xl bg-accent/10 px-4 py-3 text-sm font-semibold text-accent">{state.error}</p> : null}
        <p className="text-xs text-muted">{ready ? (encargo ? "Queda en la lista de pedidos, en “Encargos”, con su enlace de seguimiento." : "Queda en la lista de pedidos, ya pagado, con su enlace de seguimiento.") : mode === "catalogo" ? "Primero elige el par." : "Primero sube la foto del par."}</p>
      </div>
    </form>
  );
}
