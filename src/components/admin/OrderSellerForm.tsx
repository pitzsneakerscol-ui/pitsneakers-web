"use client";

import { useState } from "react";
import type { SellerChoice, SellerOptions } from "@/lib/sale-shared";
import SellerFields, { type SellerStart } from "@/components/admin/SellerFields";
import SubmitOnce from "@/components/admin/SubmitOnce";

/** Anota o corrige quién vendió el par de un pedido que ya existe. */
export default function OrderSellerForm({ id, action, options, price, choice, start }: { id: number; action: (fd: FormData) => Promise<void>; options: SellerOptions; price: number; choice: SellerChoice; start: SellerStart }) {
  const [value, setValue] = useState<SellerChoice>(choice);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <div><SellerFields value={value} onChange={setValue} options={options} price={price} start={start} /></div>
      {value ? <SubmitOnce busy="Guardando…">Guardar quién lo vendió</SubmitOnce> : null}
    </form>
  );
}
