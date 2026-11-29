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

export interface ProductVariant {
  id: string
  colorName: string
  colorSlug: string
  colorHex: string
  imageUrl: string
  stockQuantity: number
  position?: number
}

export interface ProductVariantInput {
  id?: string
  colorName: string
  colorSlug?: string
  colorHex: string
  imageUrl: string
  stockQuantity: number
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
  /** Cantidad disponible en stock (suma de variantes si existen) */
  stockQuantity: number
  /** Imagen principal (portada) */
  image: string
  /** Galería ordenada de imágenes del producto (hasta 3+) */
  images?: string[]
  /** Variantes opcionales de color con foto y stock independiente */
  variants?: ProductVariant[]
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
  /** Variante de color seleccionada (si el producto tiene colores) */
  variant?: ProductVariant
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

export function getProductImages(
  product: Pick<Product, 'image' | 'images' | 'variants'>,
  selectedVariant?: ProductVariant | null,
): string[] {
  const result: string[] = []
  const pushUnique = (url?: string | null) => {
    const clean = url?.trim()
    if (clean && !result.includes(clean)) {
      result.push(clean)
    }
  }

  if (selectedVariant?.imageUrl) {
    pushUnique(selectedVariant.imageUrl)
  }

  const raw = Array.isArray(product.images) ? product.images : []
  for (const url of raw) {
    pushUnique(url)
  }

  if (result.length === 0) {
    pushUnique(product.image)
  }

  const variants = Array.isArray(product.variants) ? product.variants : []
  for (const variant of variants) {
    pushUnique(variant.imageUrl)
  }

  return result
}

export function slugifyColorName(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36)
  return cleaned || 'color'
}

export function getCartItemKey(productId: string, variant?: Pick<ProductVariant, 'colorSlug'> | string | null): string {
  const slug = typeof variant === 'string' ? variant.trim() : variant?.colorSlug?.trim()
  return slug ? `${productId}~${slug}` : productId
}

export function getDefaultVariant(product: Pick<Product, 'variants'>): ProductVariant | null {
  const variants = product.variants
  if (!variants || variants.length === 0) return null
  return variants.find((v) => v.stockQuantity > 0) ?? variants[0] ?? null
}

export function getProductDisplayImage(
  product: Pick<Product, 'image' | 'variants'>,
  variant?: ProductVariant | null,
): string {
  const variantImg = variant?.imageUrl?.trim()
  if (variantImg) return variantImg
  return product.image
}

export function getAvailableStock(
  product: Pick<Product, 'stockQuantity' | 'variants'>,
  variant?: ProductVariant | null,
): number {
  if (variant) {
    return Math.max(0, Math.floor(variant.stockQuantity))
  }
  if (product.variants && product.variants.length > 0) {
    return product.variants.reduce((sum, v) => sum + Math.max(0, Math.floor(v.stockQuantity)), 0)
  }
  return Math.max(0, Math.floor(product.stockQuantity))
}
