<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import CatalogFilters from '@/components/CatalogFilters.vue'
import HeroSection from '@/components/HeroSection.vue'
import ProductDetailModal from '@/components/ProductDetailModal.vue'
import ProductGrid from '@/components/ProductGrid.vue'
import SharedOrderModal from '@/components/SharedOrderModal.vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { useIntro } from '@/composables/useIntro'
import { resolveCategoryLabel } from '@/data/products'
import { useCartStore } from '@/stores/cart'
import { useCatalogStore } from '@/stores/catalog'
import {
  getEffectivePrice,
  type CartItem,
  type Product,
  type ProductCategoryId,
  type SortOption,
} from '@/types/catalog'
import { normalizeText, parseOrderItemsParam } from '@/utils/whatsapp'

const catalog = useCatalogStore()
const cart = useCartStore()

const searchQuery = ref('')
const selectedCategory = ref<'all' | ProductCategoryId>('all')
const selectedSubcategory = ref<'all' | string>('all')
const onlyOffers = ref(false)
const sortBy = ref<SortOption>('featured')
const selectedProduct = ref<Product | null>(null)
const selectedProductQty = ref(1)
const selectedProductVariantSlug = ref<string | null>(null)
const isInspectingQuoteItem = ref(false)
const sharedOrderItems = ref<CartItem[]>([])
const sharedOrderCustomer = ref('')
const sharedOrderMissingCount = ref(0)
const isLoadingSharedOrder = ref(false)
const catalogSectionRef = ref<HTMLElement | null>(null)
const { isIntroRevealed, completeIntro } = useIntro()
let ctx: gsap.Context | undefined

watch(selectedCategory, () => {
  selectedSubcategory.value = 'all'
})

function extractIncomingShareLink(): {
  kind: 'product' | 'order'
  productId?: string
  qty?: number
  colorSlug?: string
  rawItems?: string
  customerName: string
} | null {
  if (typeof window === 'undefined') return null
  const url = new URL(window.location.href)
  const params = url.searchParams
  const pathname = url.pathname.replace(/\/+$/, '') || '/'
  const customerName = params.get('cliente')?.trim() ?? ''

  // Ruta /p/:id o query ?producto=:id
  const pathProductMatch = pathname.match(/^\/p\/([^/]+)$/)
  const productId = (pathProductMatch?.[1] ? decodeURIComponent(pathProductMatch[1]) : params.get('producto'))?.trim()
  if (productId) {
    const qtyParam = Number(params.get('qty'))
    const qty = Number.isFinite(qtyParam) && qtyParam > 0 ? Math.min(99, Math.floor(qtyParam)) : 1
    const colorSlug = params.get('color')?.trim() || undefined
    return { kind: 'product', productId, qty, colorSlug, customerName }
  }

  // Ruta /pedido?items=... o query ?pedido=...
  const rawItems = (pathname === '/pedido' ? params.get('items') : params.get('pedido'))?.trim()
  if (rawItems) {
    return { kind: 'order', rawItems, customerName }
  }

  return null
}

function clearShareQueryParams() {
  if (typeof window === 'undefined' || typeof window.history?.replaceState !== 'function') return
  const url = new URL(window.location.href)
  const isSharePath = /^\/(p\/[^/]+|pedido)\/?$/.test(url.pathname)
  const hadShareParams =
    url.searchParams.has('producto') ||
    url.searchParams.has('qty') ||
    url.searchParams.has('color') ||
    url.searchParams.has('pedido') ||
    url.searchParams.has('items') ||
    url.searchParams.has('cliente')

  if (!isSharePath && !hadShareParams) return

  url.searchParams.delete('producto')
  url.searchParams.delete('qty')
  url.searchParams.delete('color')
  url.searchParams.delete('pedido')
  url.searchParams.delete('items')
  url.searchParams.delete('cliente')
  const cleanPath = isSharePath ? '/' : url.pathname
  window.history.replaceState({}, '', `${cleanPath}${url.search}${url.hash}`)
}

function handleOpenDetail(product: Product, variantSlug?: string) {
  selectedProductQty.value = 1
  selectedProductVariantSlug.value = variantSlug ?? null
  isInspectingQuoteItem.value = false
  selectedProduct.value = product
}

function handleInspectQuoteItem(product: Product, variantSlug?: string) {
  selectedProductQty.value = 1
  selectedProductVariantSlug.value = variantSlug ?? null
  isInspectingQuoteItem.value = true
  selectedProduct.value = product
}

function handleCloseDetail() {
  selectedProduct.value = null
  selectedProductQty.value = 1
  selectedProductVariantSlug.value = null
  isInspectingQuoteItem.value = false
}

function handleCloseSharedOrder() {
  sharedOrderItems.value = []
  sharedOrderCustomer.value = ''
  sharedOrderMissingCount.value = 0
  isLoadingSharedOrder.value = false
  clearShareQueryParams()
}

function applyDeepLinkFromUrl(isFinalLoad: boolean): boolean {
  const incoming = extractIncomingShareLink()
  if (!incoming) {
    isLoadingSharedOrder.value = false
    return false
  }

  completeIntro()

  if (incoming.kind === 'product' && incoming.productId) {
    const product = catalog.productMap[incoming.productId]
    if (product) {
      const matchedVariant = incoming.colorSlug
        ? product.variants?.find((v) => v.colorSlug === incoming.colorSlug)
        : undefined
      sharedOrderItems.value = [
        {
          product,
          quantity: incoming.qty ?? 1,
          ...(matchedVariant ? { variant: matchedVariant } : {}),
        },
      ]
      sharedOrderCustomer.value = incoming.customerName
      sharedOrderMissingCount.value = 0
      isLoadingSharedOrder.value = false
      return true
    }

    if (isFinalLoad) {
      isLoadingSharedOrder.value = false
    } else {
      isLoadingSharedOrder.value = true
    }
    return false
  }

  if (incoming.kind === 'order' && incoming.rawItems) {
    const requestedSegments = incoming.rawItems
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const parsed = parseOrderItemsParam(incoming.rawItems, catalog.products)
    if (parsed.length > 0) {
      sharedOrderItems.value = parsed
      sharedOrderCustomer.value = incoming.customerName
      sharedOrderMissingCount.value = Math.max(0, requestedSegments.length - parsed.length)
      isLoadingSharedOrder.value = false
      return true
    }

    if (isFinalLoad) {
      isLoadingSharedOrder.value = false
    } else {
      isLoadingSharedOrder.value = true
    }
    return false
  }

  return false
}

onMounted(async () => {
  applyDeepLinkFromUrl(false)
  await catalog.fetchPublicProducts()
  cart.rehydrateFromCatalog(catalog.products)
  applyDeepLinkFromUrl(true)
})

watch(isIntroRevealed, async (revealed) => {
  if (!revealed || !catalogSectionRef.value || prefersReducedMotion()) return

  await nextTick()

  if (!ctx) {
    ctx = gsap.context(() => {}, catalogSectionRef.value)
  }

  ctx.add(() => {
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
    tl.fromTo(
      catalogSectionRef.value,
      { autoAlpha: 0, y: 30 },
      { autoAlpha: 1, y: 0, duration: 0.7, delay: 0.32, clearProps: 'transform,opacity,visibility' },
    )
      .fromTo(
        '.catalog-heading',
        { autoAlpha: 0, y: 18 },
        { autoAlpha: 1, y: 0, duration: 0.5, clearProps: 'transform,opacity,visibility' },
        '-=0.4',
      )
      .fromTo(
        '.catalog-filters',
        { autoAlpha: 0, y: 16 },
        { autoAlpha: 1, y: 0, duration: 0.5, clearProps: 'transform,opacity,visibility' },
        '-=0.35',
      )
  })
})

onUnmounted(() => {
  ctx?.revert()
})

const categoryCounts = computed<Record<string, number>>(() => {
  const counts: Record<string, number> = {}
  for (const cat of catalog.categories) {
    counts[cat.id] = 0
  }
  for (const product of catalog.products) {
    const key = product.categoryId || product.type
    counts[key] = (counts[key] ?? 0) + 1
  }
  return counts
})

const activeSubcategories = computed(() => {
  if (selectedCategory.value === 'all') return []
  return catalog.getSubcategoriesForCategory(selectedCategory.value)
})

const subcategoryCounts = computed<Record<string, number>>(() => {
  const counts: Record<string, number> = {}
  for (const sub of activeSubcategories.value) {
    counts[sub.id] = 0
  }
  for (const product of catalog.products) {
    if (product.subcategoryId) {
      counts[product.subcategoryId] = (counts[product.subcategoryId] ?? 0) + 1
    }
  }
  return counts
})

const offersCount = computed(
  () => catalog.products.filter((product) => Boolean(product.isOnSale)).length,
)

const filteredProducts = computed<Product[]>(() => {
  const normalizedQuery = normalizeText(searchQuery.value)

  const matching = catalog.products.filter((product) => {
    const productCatId = product.categoryId || product.type
    const matchesCategory =
      selectedCategory.value === 'all' || productCatId === selectedCategory.value
    if (!matchesCategory) return false

    const matchesSubcategory =
      selectedSubcategory.value === 'all' || product.subcategoryId === selectedSubcategory.value
    if (!matchesSubcategory) return false

    if (onlyOffers.value && !product.isOnSale) return false

    if (!normalizedQuery) return true

    const categoryLabel = resolveCategoryLabel(product, catalog.categories)
    const subcategoryLabel = product.subcategoryName ?? ''
    const searchable = normalizeText(
      `${product.title} ${product.shortDescription} ${product.fullDescription} ${categoryLabel} ${subcategoryLabel}`,
    )
    return searchable.includes(normalizedQuery)
  })

  if (sortBy.value === 'price-asc') {
    return [...matching].sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b))
  }

  if (sortBy.value === 'price-desc') {
    return [...matching].sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a))
  }

  return [...matching].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)))
})

const hasActiveFilters = computed(
  () =>
    searchQuery.value.trim() !== '' ||
    selectedCategory.value !== 'all' ||
    selectedSubcategory.value !== 'all' ||
    onlyOffers.value ||
    sortBy.value !== 'featured',
)

function resetFilters() {
  searchQuery.value = ''
  selectedCategory.value = 'all'
  selectedSubcategory.value = 'all'
  onlyOffers.value = false
  sortBy.value = 'featured'
}
</script>

<template>
  <div class="catalog-page">
    <HeroSection
      :total-products="catalog.products.length"
      :total-categories="catalog.categories.length"
    />

    <section
      id="catalogo"
      ref="catalogSectionRef"
      class="catalog-section"
      :class="{ 'is-intro-hidden': !isIntroRevealed }"
    >
      <div class="container catalog-section__inner">
        <div class="catalog-heading">
          <div>
            <span class="catalog-heading__eyebrow">Colección</span>
            <h2 class="catalog-heading__title">Explora por categoría</h2>
          </div>
          <p class="catalog-heading__hint">
            Añade varios productos al carrito o solicita un artículo directo por WhatsApp.
          </p>
        </div>

        <CatalogFilters
          v-model:search-query="searchQuery"
          v-model:selected-category="selectedCategory"
          v-model:selected-subcategory="selectedSubcategory"
          v-model:only-offers="onlyOffers"
          v-model:sort-by="sortBy"
          :categories="catalog.categories"
          :subcategories="activeSubcategories"
          :category-counts="categoryCounts"
          :subcategory-counts="subcategoryCounts"
          :offers-count="offersCount"
          :total-products="catalog.products.length"
          :filtered-count="filteredProducts.length"
          @reset="resetFilters"
        />

        <ProductGrid
          :products="filteredProducts"
          :has-active-filters="hasActiveFilters"
          @open-detail="handleOpenDetail"
          @reset-filters="resetFilters"
        />
      </div>
    </section>

    <ProductDetailModal
      :product="selectedProduct"
      :initial-quantity="selectedProductQty"
      :initial-variant-slug="selectedProductVariantSlug"
      :readonly="isInspectingQuoteItem"
      @close="handleCloseDetail"
    />

    <SharedOrderModal
      :items="sharedOrderItems"
      :customer-name="sharedOrderCustomer"
      :is-loading="isLoadingSharedOrder"
      :missing-count="sharedOrderMissingCount"
      @close="handleCloseSharedOrder"
      @inspect-product="handleInspectQuoteItem"
    />
  </div>
</template>

<style scoped>
.catalog-section {
  padding: clamp(1.75rem, 4.5vw, 3.25rem) 0 clamp(3.25rem, 7vw, 5rem);
  scroll-margin-top: calc(var(--header-height) + 1rem);
}

.catalog-section__inner {
  display: flex;
  flex-direction: column;
  gap: 1.35rem;
}

.catalog-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.65rem 1.5rem;
}

.catalog-heading__eyebrow {
  display: inline-block;
  padding: 0.22rem 0.65rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  margin-bottom: 0.4rem;
}

.catalog-heading__title {
  font-size: clamp(1.35rem, 2.5vw, 1.95rem);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--ink-primary);
}

.catalog-heading__hint {
  font-size: 0.88rem;
  color: var(--ink-secondary);
}

@media (max-width: 640px) {
  .catalog-heading {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
