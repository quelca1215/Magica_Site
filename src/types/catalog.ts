export type ProductCategoryId = string

export interface CategoryDefinition {
  id: string
  slug: string
  label: string
  description: string
  sortOrder?: number
  active?: boolean
}

export interface SubcategoryDefinition {
  id: string
  categoryId: string
  slug: string
  label: string
  description?: string
  sortOrder?: number
  active?: boolean
}

export interface ProductOfferInput {
  enabled: boolean
  offerPrice: number | null
  label?: string
  startsAt?: string | null
  endsAt?: string | null
}

export interface Product {
  id: string
  title: string
  /** Identificador o slug de la categoría para filtrado dinámico */
  type: ProductCategoryId
  categoryId?: string
  categoryName?: string
  subcategoryId?: string | null
  subcategorySlug?: string | null
  subcategoryName?: string | null
  shortDescription: string
  fullDescription: string
  /** Precio regular */
  price: number
  /** Precio en oferta si el producto tiene oferta activa */
  offerPrice?: number | null
  isOnSale?: boolean
  offerLabel?: string | null
  discountPercent?: number | null
  /** Cantidad disponible en stock */
  stockQuantity: number
  image: string
  badge?: string
  featured?: boolean
  active?: boolean
  /**
   * Enlace o ID del producto en tu Catálogo de WhatsApp Business.
   */
  whatsappCatalogUrl?: string
}

export interface CartItem {
  product: Product
  quantity: number
}

export type SortOption = 'featured' | 'price-asc' | 'price-desc'

export function getEffectivePrice(product: Product): number {
  if (
    product.isOnSale &&
    typeof product.offerPrice === 'number' &&
    Number.isFinite(product.offerPrice) &&
    product.offerPrice >= 0 &&
    product.offerPrice < product.price
  ) {
    return product.offerPrice
  }
  return product.price
}

export function getDiscountPercent(product: Product): number | null {
  if (!product.isOnSale || typeof product.offerPrice !== 'number' || product.price <= 0) {
    return null
  }
  if (product.offerPrice >= product.price) return null
  if (typeof product.discountPercent === 'number') return product.discountPercent
  return Math.round(((product.price - product.offerPrice) / product.price) * 100)
}
