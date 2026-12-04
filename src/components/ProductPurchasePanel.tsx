"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Product, ProductGroup } from "@/types/product";
import { formatPrice } from "@/lib/format";
import { DELIVERY_FEE } from "@/lib/delivery-shared";
import { freeShippingLive } from "@/lib/sale";
import { groupPriceRange } from "@/lib/grouping";
import { WhatsAppButtonLarge } from "@/components/WhatsAppButton";
import ScarcityBadge from "@/components/ScarcityBadge";
import CheckoutForm from "@/components/CheckoutForm";
import OfferBox from "@/components/cuenta/OfferBox";
import { shareLink } from "@/lib/native";
import SizeHelp from "@/components/SizeHelp";
import { euOf } from "@/lib/sizes";
import { btnAccent } from "@/components/reseller/ui";
import { productParams, trackMeta } from "@/lib/meta-client";

interface Option {
  key: string;
  size: string;
  condition: Product["condition"];
  price: number;
  /** Esta talla está en rebaja (precio "antes" mayor al actual). */
  sale: boolean;
  variant: Product;
}

/** Fila desplegable (como "Buyer Promise" en StockX). */
function InfoRow({ title, aside, children }: { title: string; aside?: string; children: React.ReactNode }) {
  return (
    <details className="group border-b border-line">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <span className="flex items-center gap-3 font-normal text-muted">
          {aside && <span className="text-xs capitalize">{aside}</span>}
          <svg viewBox="0 0 24 24" className="h-4 w-4 transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </summary>
      <div className="pb-4 text-sm leading-relaxed text-muted">{children}</div>
    </details>
  );
}

/** Lo que la persona necesita saber justo antes de pagar, a la vista y sin abrir nada (el detalle sigue en los desplegables). */
function BuyAssurance({ payEnabled }: { payEnabled: boolean }) {
  const items: { text: string; icon: React.ReactNode }[] = [
    { text: "Verificado a mano por Pitsneakers", icon: <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3zM9 12l2 2 4-4" /> },
    { text: "Envío a todo el país o recoges en Bogotá", icon: <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7M7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" /> },
    { text: "5 días hábiles para devolverlo", icon: <path d="M4 12a8 8 0 1 0 2.3-5.6M4 5v4h4" /> },
  ];
  return (
    <div className="mt-4 border-t border-line pt-3">
      <ul className="space-y-1.5 text-xs text-muted">
        {items.map((it) => (
          <li key={it.text} className="flex items-center gap-2">
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-ink" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{it.icon}</svg>
            {it.text}
          </li>
        ))}
      </ul>
      {payEnabled && <p className="mt-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted">PSE · Nequi · Tarjeta — pago seguro en Wompi</p>}
    </div>
  );
}

function onSale(variant: Product): boolean {
  return Boolean(variant.promo && variant.priceBefore && variant.priceBefore > variant.price);
}

function buildOptions(group: ProductGroup): Option[] {
  const options: Option[] = [];

  group.variants.forEach((variant) => {
    if (variant.sizes.length === 0) {
      options.push({
        key: `${variant.id}-unica`,
        size: "Única",
        condition: variant.condition,
        price: variant.price,
        sale: onSale(variant),
        variant,
      });
      return;
    }
    variant.sizes.forEach((size) => {
      options.push({
        key: `${variant.id}-${size}`,
        size,
        condition: variant.condition,
        price: variant.price,
        sale: onSale(variant),
        variant,
      });
    });
  });

  // Si una misma talla (y estado) la venden varios, se muestra solo la opción más barata.
  const cheapest = new Map<string, Option>();
  for (const o of options) {
    const k = `${o.size}|${o.condition}`;
    const prev = cheapest.get(k);
    if (!prev || o.price < prev.price) cheapest.set(k, o);
  }
  return [...cheapest.values()].sort((a, b) => a.price - b.price || parseFloat(a.size) - parseFloat(b.size) || 0);
}

export default function ProductPurchasePanel({
  group,
  sticky = false,
  payEnabled: payEnabledProp = false,
  payTest: payTestProp = false,
  sellEnabled = false,
}: {
  group: ProductGroup;
  /** En celular, fija el botón de WhatsApp al borde inferior (página de producto). */
  sticky?: boolean;
  /** Pago en línea (Wompi) disponible: se muestra "Comprar ahora". */
  payEnabled?: boolean;
  payTest?: boolean;
  /** El panel de revendedores está activo: se invita a vender este mismo par. */
  sellEnabled?: boolean;
}) {
  // El estado del pago se pregunta al abrir la página: no depende de cuándo se construyó el sitio.
  const [pay, setPay] = useState({ enabled: payEnabledProp, test: payTestProp });
  useEffect(() => {
    let live = true;
    fetch("/api/pago/estado", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { enabled?: boolean; test?: boolean } | null) => {
        if (live && d) setPay({ enabled: Boolean(d.enabled), test: Boolean(d.test) });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const payEnabled = pay.enabled;
  const payTest = pay.test;
  const allOptions = useMemo(() => buildOptions(group), [group]);
  // Nuevos y usados van en secciones separadas: un par usado es único y trae sus propias fotos, y no debe confundirse con el nuevo.
  const newCount = allOptions.filter((o) => o.condition === "nuevo").length;
  const usedCount = allOptions.length - newCount;
  const hasBoth = newCount > 0 && usedCount > 0;
  const [tab, setTab] = useState<Product["condition"]>(newCount > 0 ? "nuevo" : "usado");
  const options = useMemo(() => (hasBoth ? allOptions.filter((o) => o.condition === tab) : allOptions), [allOptions, hasBoth, tab]);
  const multiVariant = (hasBoth ? group.variants.filter((v) => v.condition === tab) : group.variants).length > 1;
  const [selectedKey, setSelectedKey] = useState<string | undefined>(
    options.length === 1 ? options[0].key : undefined
  );
  const selected = options.find((o) => o.key === selectedKey);
  // Con el formulario de pago abierto, la barra fija se esconde: no tapa los campos y el único botón es el de pagar.
  const [paying, setPaying] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setPaying((e as CustomEvent<boolean>).detail === true);
    window.addEventListener("pit:checkout-state", on);
    return () => window.removeEventListener("pit:checkout-state", on);
  }, []);
  // "Elige talla": lleva a las tallas y las hace saludar en ola, para que se vea dónde tocar.
  const [nudge, setNudge] = useState(0);
  const askSize = () => {
    document.getElementById("tallas")?.scrollIntoView({ behavior: "smooth", block: "center" });
    setNudge((n) => n + 1);
  };
  /** Talla en numeración colombiana/europea (39, 40, 42,5…); null si no aplica (ropa, Crocs, talla única). */
  const euFor = (size: string) => euOf(size, group);
  const selectedEu = selected ? euFor(selected.size) : null;
  const anyEu = options.some((o) => euFor(o.size) !== null);
  const prices = options.map((o) => o.price);
  const min = prices.length ? Math.min(...prices) : groupPriceRange(group).min;
  const max = prices.length ? Math.max(...prices) : groupPriceRange(group).max;
  const activeVariant = selected ? selected.variant : !multiVariant ? options[0]?.variant : undefined;
  const activePromo =
    activeVariant?.promo && activeVariant.priceBefore && activeVariant.priceBefore > activeVariant.price
      ? activeVariant
      : undefined;

  const priceLabel = selected
    ? formatPrice(selected.price)
    : multiVariant
      ? `Desde ${formatPrice(min)}`
      : formatPrice(options[0]?.price ?? min);
  const ready = !multiVariant || Boolean(selected);
  // Píxel de Meta: elegir talla es lo más parecido a "agregar al carrito" (la tienda no tiene carrito).
  const selectedSlot = selected?.key;
  const selectedPrice = selected?.price ?? 0;
  const hasChoice = options.length > 1;
  useEffect(() => {
    // Solo cuando la persona escoge entre varias opciones; si hay una sola, ya viene elegida y no cuenta.
    if (!selectedSlot || !hasChoice) return;
    trackMeta("AddToCart", productParams({ slug: group.groupSlug, name: `${group.brand} ${group.name}`, value: selectedPrice, category: group.category }));
  }, [selectedSlot, selectedPrice, hasChoice, group.groupSlug, group.brand, group.name, group.category]);
  const showWhatsApp = (selected?.condition ?? options[0]?.condition) === "usado" || !payEnabled;
  // Miniatura del par para el formulario de compra (las fotos del catálogo tienen versión pequeña en /products/t/).
  const cover = group.images[0] ?? "";
  const thumbMatch = /^\/products\/([^/]+)\.(?:webp|png|jpe?g)$/i.exec(cover);
  const thumb = thumbMatch ? `/products/t/${thumbMatch[1]}.webp` : cover || undefined;

  return (
    // min-w-0: sin esto, un nombre largo dentro del formulario de pago ensanchaba toda la columna y la página se salía de la pantalla en celular.
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">
        {group.brand}
      </p>
      <h1 className="mt-2 font-display text-3xl tracking-wide sm:text-4xl">
        {group.name}
      </h1>
      {group.colorway && (
        <p className="mt-1 text-sm text-muted">{group.colorway}</p>
      )}

      <ScarcityBadge group={group} className="mt-3" />
      <button
        type="button"
        onClick={() => void shareLink({ title: `${group.brand} ${group.name}`, text: `Mira este par en Pitsneakers: ${group.brand} ${group.name}`, url: `${window.location.origin}/producto/${group.groupSlug}` })}
        className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted transition hover:border-ink hover:text-ink"
      >
        Compartir
      </button>

      {hasBoth && (
        <div className="mt-6">
          <div role="tablist" aria-label="Estado del par" className="grid grid-cols-2 rounded-xl bg-paper p-1">
            {(
              [
                ["nuevo", "Nuevos", newCount, "talla"],
                ["usado", "Usados", usedCount, "par"],
              ] as const
            ).map(([key, label, n, unit]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => {
                  setTab(key);
                  // Si esa sección tiene una sola opción, queda elegida (igual que al abrir la página).
                  const inTab = allOptions.filter((o) => o.condition === key);
                  setSelectedKey(inTab.length === 1 ? inTab[0].key : undefined);
                }}
                className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${tab === key ? "bg-ink text-white shadow" : "text-muted hover:text-ink"}`}
              >
                {label}
                <span className={`ml-1.5 text-[11px] font-normal ${tab === key ? "text-white/70" : "text-muted"}`}>
                  {n} {unit}
                  {n === 1 ? "" : unit === "par" ? "es" : "s"}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          {hasBoth ? (tab === "usado" ? "Elige el par usado" : "Elige la talla nueva") : multiVariant ? "Elige talla y estado" : "Talla"}
          {selected
            ? ` — seleccionada: Talla ${selected.size}${selectedEu ? ` (EU ${selectedEu})` : ""}${
                multiVariant ? ` · ${selected.condition}` : ""
              }`
            : " — selecciona una opción"}
        </p>
        {anyEu && (
          <p className="mt-1 text-xs text-muted">
            Tallas en US, con su equivalente EU (la numeración que se usa en Colombia: 39, 40, 41…).
          </p>
        )}
        <SizeHelp brand={group.brand} name={group.name} sizes={options.map((o) => o.size)} />
        <div id="tallas" key={nudge} className={`mt-3 flex scroll-mt-28 flex-wrap gap-2 ${nudge > 0 ? "sizes-nudge" : ""}`}>
          {options.map((o, i) => (
            <button
              key={o.key}
              type="button"
              aria-pressed={selectedKey === o.key}
              style={{ "--i": i } as React.CSSProperties}
              onClick={() =>
                setSelectedKey((current) => (current === o.key ? undefined : o.key))
              }
              className={`rounded-md border px-3 py-2.5 text-sm font-medium transition ${
                o.sale ? "size-sale " : ""
              }${selectedKey === o.key && hasChoice ? "size-on " : ""}${
                selectedKey === o.key
                  ? "border-ink bg-ink text-white"
                  : o.sale
                    ? "border-accent bg-paper-raised text-ink"
                    : "border-line bg-paper-raised text-ink hover:border-ink"
              }`}
            >
              {multiVariant ? (
                <span className="flex flex-col items-start leading-tight">
                  <span className="flex items-center gap-1.5">
                    {o.variant.photos?.[0] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={o.variant.photos[0]} alt="" loading="lazy" className="-ml-1 mr-0.5 h-7 w-7 rounded object-cover" />
                    )}
                    Talla {o.size}
                    {euFor(o.size) && (
                      <span className={`text-[11px] font-normal ${selectedKey === o.key ? "text-white/70" : "text-muted"}`}>· EU {euFor(o.size)}</span>
                    )}
                    {o.sale && (
                      <span className="rounded-full bg-accent px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white">
                        Sale
                      </span>
                    )}
                  </span>
                  <span
                    className={`text-[10px] uppercase tracking-wide ${
                      selectedKey === o.key ? "text-white/70" : o.sale ? "font-semibold text-accent" : "text-muted"
                    }`}
                  >
                    {o.condition} · {formatPrice(o.price)}
                  </span>
                  {/* La opción más barata, marcada (solo si de verdad hay precios distintos). */}
                  {max !== min && o.price === min && (
                    <span className={`mt-0.5 text-[9px] font-bold uppercase tracking-wider ${selectedKey === o.key ? "text-white/70" : "text-emerald-600"}`}>
                      ★ Mejor precio
                    </span>
                  )}
                </span>
              ) : (
                <span className="flex items-center gap-1.5">
                  {o.size}
                  {euFor(o.size) && (
                    <span className={`text-[11px] font-normal ${selectedKey === o.key ? "text-white/70" : "text-muted"}`}>· EU {euFor(o.size)}</span>
                  )}
                  {o.sale && (
                    <span className="rounded-full bg-accent px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white">
                      Sale
                    </span>
                  )}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {tab === "usado" && options.some((o) => o.condition === "usado") && (
        <div className="mt-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide">Par usado</p>
          <p className="mt-1 text-sm text-muted">
            Cada par usado es único. Las fotos de la izquierda son del modelo; las de abajo son del par real que recibirás, revisado por Pitsneakers antes de publicarse.
          </p>
          {selected?.condition === "usado" ? (
            <>
              <p className="mt-2 text-sm font-medium">{selected.variant.description.replace(/ ?(Fotos reales del par\. )?Comisión incluida en el precio\./, "").trim() || "Usado."}</p>
              {selected.variant.photos && selected.variant.photos.length > 0 ? (
                <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {selected.variant.photos.map((src, n) => (
                    <li key={src}>
                      <a href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-line bg-paper">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt={`Foto ${n + 1} del par usado, talla ${selected.size}`} loading="lazy" className="aspect-square w-full object-cover" />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-muted">Escríbenos por WhatsApp y te enviamos fotos de este par.</p>
              )}
            </>
          ) : (
            <p className="mt-2 text-xs text-muted">Elige un par para ver sus fotos reales.</p>
          )}
        </div>
      )}

      {/* Tarjeta de compra (como StockX): precio, "Hacer oferta" y "Comprar ahora" lado a lado, y WhatsApp debajo. */}
      <div className={`mt-6 rounded-2xl border border-line bg-paper-raised p-4 sm:p-5 ${sticky && !payEnabled ? "hidden lg:block" : ""}`}>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          {ready && payEnabled ? "Comprar ahora por" : "Precio"}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          {activePromo && (
            <p className="text-lg text-muted line-through">
              {formatPrice(activePromo.priceBefore!)}
            </p>
          )}
          <p key={selected?.key ?? "base"} className={`price-tick text-3xl font-semibold tabular-nums ${activePromo ? "text-accent" : ""}`}>
            {selected
              ? formatPrice(selected.price)
              : multiVariant
                ? `Desde ${formatPrice(min)}`
                : formatPrice(options[0]?.price ?? min)}
          </p>
          {(!multiVariant || selected) && (
            <span
              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${
                (selected?.condition ?? options[0]?.condition) === "nuevo"
                  ? "bg-ink text-white"
                  : "bg-line text-ink"
              }`}
            >
              {selected?.condition ?? options[0]?.condition}
            </span>
          )}
          {multiVariant && !selected && max !== min && (
            <span className="text-sm text-muted">hasta {formatPrice(max)}</span>
          )}
        </div>

        {!multiVariant || selected ? (
          <>
            {/* Lado a lado; el que se abre (formulario o aviso) pasa al frente y ocupa todo el ancho. */}
            <div className="mt-4 flex flex-wrap gap-3">
              <div className="min-w-[140px] flex-1 empty:hidden has-[form]:order-first has-[form]:basis-full has-[[role=status]]:order-first has-[[role=status]]:basis-full">
                <OfferBox
                  key={`of-${selected?.key ?? "unico"}`}
                  productId={(selected ? selected.variant : options[0].variant).id}
                  size={selected ? selected.size : options[0].size}
                  name={`${group.brand} ${group.name}`}
                  price={selected ? selected.price : options[0].price}
                  slug={group.groupSlug}
                />
              </div>
              {payEnabled && (
                <div id="comprar-ahora" className="min-w-[140px] flex-1 scroll-mt-24 has-[form]:order-first has-[form]:basis-full">
                  <CheckoutForm
                    key={selected?.key ?? "unico"}
                    productId={(selected ? selected.variant : options[0].variant).id}
                    size={selected ? selected.size : options[0].size}
                    name={`${group.brand} ${group.name}`}
                    price={selected ? selected.price : options[0].price}
                    test={payTest}
                    image={thumb}
                  />
                </div>
              )}
            </div>
            {/* WhatsApp solo en los usados (ahí se coordina el estado del par). Si el pago en línea está apagado, queda como único camino para comprar. */}
            {showWhatsApp && (
              <>
                <div className="mt-3">
                  <WhatsAppButtonLarge
                    product={selected ? selected.variant : options[0].variant}
                    size={selected ? selected.size : undefined}
                  />
                </div>
                <p className="mt-3 text-xs text-muted">
                  Te lleva directo a WhatsApp con el producto
                  {selected ? ` y la talla ${selected.size}` : ""} ya escrito en el
                  mensaje.
                </p>
              </>
            )}
          </>
        ) : (
          <button type="button" onClick={askSize} className="mt-4 w-full rounded-full border border-dashed border-ink/30 px-8 py-4 text-center text-sm font-medium text-muted transition hover:border-ink hover:text-ink">
            Elige tu talla para continuar
          </button>
        )}
        <BuyAssurance payEnabled={payEnabled} />
      </div>

      {/* Desplegables como en StockX, con lo que dicen nuestras políticas. */}
      <div className="mt-4 border-t border-line">
        <InfoRow title="Compra segura">
          <p>Los precios están en pesos colombianos e incluyen la comisión de Pitsneakers. Pagas con PSE, Nequi o tarjeta en Wompi, y el costo de procesar el pago lo ves antes de confirmar.</p>
        </InfoRow>
        <InfoRow title="Envíos y devoluciones">
          <p>Enviamos por transportadora a todo el país. {freeShippingLive() ? `El envío es gratis mientras dure la campaña; fuera de ella cuesta ${formatPrice(DELIVERY_FEE)}.` : `El envío cuesta ${formatPrice(DELIVERY_FEE)}.`} Lo ves en el total antes de pagar. Cuando sale tu pedido te mandamos el número de guía por correo, y puedes seguirlo en la página de tu pedido. Si estás en Bogotá, puedes elegir recogerlo gratis en nuestro punto de verificación.</p>
          <p className="mt-2">En compras a distancia puedes devolver el par dentro de los 5 días hábiles siguientes a recibirlo y te reembolsamos el dinero (derecho de retracto, Ley 1480 de 2011). <Link href="/politicas" className="font-semibold underline underline-offset-4">Ver políticas</Link></p>
        </InfoRow>
        <InfoRow title="Verificado por Pitsneakers" aside={ready ? `Estado: ${selected?.condition ?? options[0]?.condition}` : undefined}>
          <p>Cada par o prenda pasa por revisión física y autenticación antes de publicarse, y queda bajo nuestra intermediación hasta que la venta se cierra con el comprador. <Link href="/verificacion" className="font-semibold underline underline-offset-4">Cómo verificamos</Link></p>
        </InfoRow>
      </div>

      {sellEnabled && group.category === "sneakers" && (
        <p className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl bg-paper px-4 py-3 text-sm">
          <span className="text-muted">¿Tienes este par y lo quieres vender?</span>
          <Link href="/revendedores" className="font-semibold underline underline-offset-4 hover:text-accent">Véndelo con nosotros →</Link>
        </p>
      )}

      <div className="mt-8 border-t border-line pt-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide">
          Descripción
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {group.description}
        </p>
      </div>

      {sticky && !paying && (
        <div
          className="buybar-in fixed inset-x-0 z-40 border-t border-line bg-paper/95 px-4 py-3 shadow-[0_-10px_30px_-18px_rgba(0,0,0,0.35)] backdrop-blur lg:hidden"
          style={{ bottom: "calc(4rem + env(safe-area-inset-bottom))" }}
        >
          <div className="mx-auto flex max-w-lg items-center gap-3">
            <div className="min-w-0 shrink-0 leading-tight">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                {selected ? `Talla ${selected.size}${selectedEu ? ` · EU ${selectedEu}` : ""}` : "Precio"}
              </p>
              <p key={selected?.key ?? "base"} className={`price-tick text-lg font-semibold tabular-nums ${activePromo ? "text-accent" : ""}`}>{priceLabel}</p>
            </div>
            {ready && payEnabled ? (
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new Event("pit:open-checkout"));
                  setTimeout(() => document.getElementById("comprar-ahora")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
                }}
                key={selected?.key ?? "unico"}
                className={`${btnAccent} btn-buy buy-pop min-w-0 flex-1 !px-4 !py-3 !text-sm`}
              >
                Comprar ahora
                <span className="buy-arrow" aria-hidden="true">→</span>
              </button>
            ) : ready ? (
              <WhatsAppButtonLarge
                product={selected ? selected.variant : options[0].variant}
                size={selected ? selected.size : undefined}
                className="!px-4 !py-3 !text-sm"
              />
            ) : (
              <button type="button" onClick={askSize} className="flex-1 rounded-full border border-dashed border-ink/40 px-4 py-3 text-center text-xs font-semibold uppercase tracking-wide text-ink transition active:scale-[0.98]">
                Elige tu talla ↑
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
