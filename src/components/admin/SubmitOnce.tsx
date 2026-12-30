"use client";

import { useFormStatus } from "react-dom";
import { btnPrimary } from "@/components/reseller/ui";

/** Botón de enviar que se apaga mientras el formulario se guarda: subir fotos tarda y un segundo toque repetiría el envío. */
export default function SubmitOnce({ children, busy, className = btnPrimary }: { children: React.ReactNode; busy: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? busy : children}
    </button>
  );
}
