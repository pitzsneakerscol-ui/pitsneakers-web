import type { Metadata } from "next";
import Link from "next/link";
import { getAllProducts } from "@/lib/products";
import SaleForm from "@/components/admin/SaleForm";
import type { SaleProduct } from "@/lib/sale-shared";

export const metadata: Metadata = { title: "Crear pedido" };

export default async function NuevaVentaPage() {
  const products: SaleProduct[] = (await getAllProducts()).map((p) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    colorway: p.colorway ?? "",
    price: p.price,
    sizes: p.sizes,
    condition: p.condition,
    image: p.images[0] ?? "",
  }));

  return (
    <div className="space-y-6">
      <header>
        <Link href="/admin/pedidos" className="text-xs font-semibold uppercase tracking-wide text-muted underline">← Pedidos web</Link>
        <h1 className="mt-2 font-display text-4xl tracking-wide sm:text-5xl">Crear pedido de WhatsApp o Instagram</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Para ventas que cerraste por fuera de la página. Eliges el par del catálogo con su foto, o subes la foto de uno que no está publicado; pones el cliente, por dónde fue la venta y en qué paso va. El pedido queda en la lista con el mismo proceso de una compra de la web: verificación, fotos de recepción, despacho y entrega.
        </p>
      </header>
      <SaleForm products={products} />
    </div>
  );
}
