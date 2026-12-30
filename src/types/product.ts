export type ProductCategory = "sneakers" | "streetwear";
export type ProductCondition = "nuevo" | "usado";

export interface Product {
  id: string;
  slug: string;
  name: string;
  brand: string;
  colorway?: string;
  category: ProductCategory;
  subcategory?: string;
  price: number;
  priceBefore?: number;
  promo?: boolean;
  /** Pesos que la campaña sumó a este precio (Black Friday: cubre el envío gratis). Ya está incluido en `price`. */
  markup?: number;
  sizes: string[];
  /** Tallas que su vendedor no ha confirmado esta semana ("" si el par no lleva talla): no se compran en línea, se consultan por WhatsApp. */
  consult?: string[];
  condition: ProductCondition;
  description: string;
  images: string[];
  /** Pares usados: fotos reales del par (las del modelo van en `images`). Solo salen en la sección de usados. */
  photos?: string[];
  featured?: boolean;
  isNew?: boolean;
  dateAdded: string;
}

/** Un grupo de una o más filas (variantes) que son la misma silueta/colorway,
 * pero con precio, talla y/o condición distintos (ej. varios pares del mismo
 * modelo consignados por diferentes vendedores). */
export interface ProductGroup {
  groupSlug: string;
  name: string;
  brand: string;
  colorway?: string;
  category: ProductCategory;
  subcategory?: string;
  description: string;
  images: string[];
  featured: boolean;
  isNew: boolean;
  dateAdded: string;
  variants: Product[];
}

/** Lo mínimo que necesita una tarjeta del catálogo: así la página no envía al navegador la ficha completa de cada par. */
export interface CardGroup {
  groupSlug: string;
  name: string;
  brand: string;
  colorway?: string;
  category: ProductCategory;
  images: string[];
  isNew: boolean;
  variants: Pick<Product, "price" | "priceBefore" | "promo" | "condition">[];
}
