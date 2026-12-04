"use client";

const DURATION = 680;

/** Arranca despacio, acelera y aterriza suave. */
function ease(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * El par "viaja" al formulario de pago: una copia pequeña de la foto sale de la galería de la ficha (`[data-pair-photo]`)
 * y aterriza en la miniatura del formulario (`target`). Si la galería no está a la vista, baja desde arriba de la miniatura.
 * Sigue a la miniatura cuadro a cuadro, así que no se pierde aunque la página se esté deslizando hacia el formulario.
 * Respeta "reducir movimiento". Devuelve una función que cancela el viaje.
 */
export function flyPairTo(target: HTMLElement | null, src: string | undefined): () => void {
  if (!target || !src || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => undefined;

  const end = target.getBoundingClientRect();
  if (end.width === 0) return () => undefined;

  const photo = document.querySelector<HTMLElement>("[data-pair-photo]")?.getBoundingClientRect();
  const visible = !!photo && photo.width > 0 && photo.bottom > 80 && photo.top < window.innerHeight - 80;
  const startSize = visible ? Math.min(photo.width, photo.height) * 0.62 : end.width * 2.6;
  const startX = visible ? photo.left + photo.width / 2 : end.left + end.width / 2 + 36;
  const startY = visible ? photo.top + photo.height / 2 : end.top + end.height / 2 - 150;

  const flyer = document.createElement("span");
  flyer.setAttribute("aria-hidden", "true");
  flyer.style.cssText = `position:fixed;left:0;top:0;z-index:70;width:${end.width}px;height:${end.height}px;display:flex;align-items:center;justify-content:center;padding:4px;border-radius:12px;background:#ebe8e2;box-shadow:0 18px 40px -14px rgba(0,0,0,.45);pointer-events:none;will-change:transform,opacity;opacity:0;transform-origin:center;`;
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.style.cssText = "width:100%;height:100%;object-fit:contain;mix-blend-mode:multiply;";
  flyer.appendChild(img);
  document.body.appendChild(flyer);

  target.style.visibility = "hidden";
  let raf = 0;
  let done = false;
  const t0 = performance.now();

  function finish(land: boolean) {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    flyer.remove();
    target!.style.visibility = "";
    if (land) target!.animate([{ transform: "scale(1.22)" }, { transform: "scale(1)" }], { duration: 340, easing: "cubic-bezier(0.2, 1.5, 0.4, 1)" });
  }

  function frame(now: number) {
    const raw = Math.min((now - t0) / DURATION, 1);
    const t = ease(raw);
    const r = target!.getBoundingClientRect();
    const cx = startX + (r.left + r.width / 2 - startX) * t;
    // Un arco leve: el par se levanta y cae en su sitio.
    const cy = startY + (r.top + r.height / 2 - startY) * t - Math.sin(Math.PI * t) * 26;
    const scale = (startSize + (r.width - startSize) * t) / r.width;
    const turn = Math.sin(Math.PI * t) * -7;
    flyer.style.opacity = String(Math.min(raw / 0.12, 1));
    flyer.style.transform = `translate(${cx - r.width / 2}px, ${cy - r.height / 2}px) scale(${scale}) rotate(${turn}deg)`;
    if (raw < 1) raf = requestAnimationFrame(frame);
    else finish(true);
  }
  raf = requestAnimationFrame(frame);

  return () => finish(false);
}
