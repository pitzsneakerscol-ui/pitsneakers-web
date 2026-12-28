"use client";

import { useEffect } from "react";

/**
 * La página no ofrece instalarse como app (el dueño pidió quitar esa hoja). Esto solo evita que Chrome en Android ponga
 * su propio aviso de instalar; la opción sigue en el menú del navegador para quien la busque.
 */
export default function NoInstallBanner() {
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    window.addEventListener("beforeinstallprompt", stop);
    return () => window.removeEventListener("beforeinstallprompt", stop);
  }, []);
  return null;
}
