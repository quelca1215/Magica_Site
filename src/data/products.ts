import catalogData from '@/data/catalog.json'
import type { CategoryDefinition, Product, SubcategoryDefinition } from '@/types/catalog'

export const PRODUCT_CATEGORIES: CategoryDefinition[] =
  catalogData.categories as CategoryDefinition[]

export const PRODUCT_SUBCATEGORIES: SubcategoryDefinition[] =
  (catalogData.subcategories as SubcategoryDefinition[] | undefined) ?? []

export const CATEGORY_MAP: Record<string, CategoryDefinition> = Object.fromEntries(
  PRODUCT_CATEGORIES.map((category) => [category.id, category]),
)

export const PRODUCTS: Product[] = catalogData.products as Product[]

export const PRODUCT_MAP: Record<string, Product> = Object.fromEntries(
  PRODUCTS.map((product) => [product.id, product]),
)

export function resolveCategoryLabel(
  product: Pick<Product, 'type' | 'categoryName'>,
  categories: CategoryDefinition[] = PRODUCT_CATEGORIES,
): string {
  if (product.categoryName) return product.categoryName
  const match = categories.find(
    (entry) => entry.id === product.type || entry.slug === product.type,
  )
  return match?.label ?? CATEGORY_MAP[product.type]?.label ?? product.type
}
