import catalogData from '@/data/catalog.json'
import type { CategoryDefinition, Product, ProductCategoryId } from '@/types/catalog'

export const PRODUCT_CATEGORIES: CategoryDefinition[] =
  catalogData.categories as CategoryDefinition[]

export const CATEGORY_MAP: Record<ProductCategoryId, CategoryDefinition> = {
  velas: PRODUCT_CATEGORIES[0]!,
  accesorios: PRODUCT_CATEGORIES[1]!,
  skincare: PRODUCT_CATEGORIES[2]!,
  hogar: PRODUCT_CATEGORIES[3]!,
}

export const PRODUCTS: Product[] = catalogData.products as Product[]

export const PRODUCT_MAP: Record<string, Product> = Object.fromEntries(
  PRODUCTS.map((product) => [product.id, product]),
)
