import type { Metadata } from "next";
import Link from "next/link";
import { getAllProducts } from "@/lib/products";
import SaleForm from "@/components/admin/SaleForm";
import { sellerOptions } from "@/lib/order-seller";
import { listOrders } from "@/lib/catalog-orders";
import { copySources, type SaleCopy, type SaleProduct } from "@/lib/sale-shared";

export const metadata: Metadata = { title: "Crear pedido" };

export default async function NuevaVentaPage({ searchParams }: { searchParams: Promise<{ de?: string; tipo?: string }> }) {
  const { de, tipo } = await searchParams;
  // Pedidos de los que se puede copiar el cliente y el envío. El que viene en el enlace (?de=) va de primero y queda elegido.
  const orders = await listOrders();
  const from = de ? orders.find((o) => o.reference === de) : undefined;
  const previous: SaleCopy[] = copySources(from ? [from, ...orders.filter((o) => o !== from)] : orders, true).slice(0, 200).map((o) => ({
    ref: o.reference,
    name: o.buyerName,
    email: o.buyerEmail,
    phone: o.buyerPhone.replace(/\D/g, "").slice(-10),
    department: o.shipDepartment,
    city: o.buyerCity,
    address: o.shipAddress,
    complement: o.shipComplement,
    document: o.shipDocument,
    // En un pedido para recoger, las indicaciones son el nombre de quien recoge: no sirven para un envío.
    notes: o.delivery === "recogida" ? "" : o.shipNotes,
    postal: o.shipPostal,
  }));
  const startRef = from && previous[0]?.ref === from.reference ? from.reference : "";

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
        <h1 className="mt-2 font-display text-4xl tracking-wide sm:text-5xl">{tipo === "encargo" ? "Crear un encargo" : "Crear pedido de WhatsApp o Instagram"}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          {tipo === "encargo"
            ? "Para un par que se pide con un abono. Llega a nuestro punto en Estados Unidos (le mandas fotos al cliente), pasa la aduana, llega a Colombia (fotos otra vez y cobro del restante) y, cuando pague, se le envía con su guía. Cada paso lo marcas desde la lista de pedidos."
            : "Para ventas que cerraste por fuera de la página. Eliges el par del catálogo con su foto, o subes la foto de uno que no está publicado; pones el cliente, por dónde fue la venta y en qué paso va. El pedido queda en la lista con el mismo proceso de una compra de la web: verificación, fotos de recepción, despacho y entrega."}
        </p>
      </header>
      <SaleForm products={products} sellers={await sellerOptions(orders)} previous={previous} startRef={startRef} startEncargo={tipo === "encargo"} />
    </div>
  );
}
