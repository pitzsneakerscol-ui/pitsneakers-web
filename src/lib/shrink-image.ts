/** Reduce una foto en el navegador (así sube rápido aunque la del celular pese 8 MB). Devuelve null si no se pudo leer. */
export async function shrinkImage(file: File, maxSide = 1000, quality = 0.78): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    return await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
  } catch {
    return null;
  }
}

/** Lo que cabe en un envío del panel (el límite es 4 MB). */
const MAX_UPLOAD = 3_500_000;

/**
 * Foto de un modelo del catálogo, lista para enviar. Si ya viene sin fondo se manda con su transparencia: pasarla a JPG le pone
 * fondo blanco y, en un par blanco, el recorte automático se come parte del tenis.
 */
export async function shrinkModelPhoto(file: File): Promise<File | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let clear = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] < 250) clear++;
      // El mismo 5 % con el que el servidor reconoce una foto ya recortada (photo-prep).
      if (clear / (px.length / 4) > 0.05) {
        const cut = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", 0.92));
        if (cut && cut.size <= MAX_UPLOAD) return new File([cut], cut.type === "image/webp" ? "foto.webp" : "foto.png", { type: cut.type });
      }
    }
  } catch {
    // Se intenta como foto normal.
  }
  const small = await shrinkImage(file, 2000, 0.92);
  return small && new File([small], "foto.jpg", { type: "image/jpeg" });
}
