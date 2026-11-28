<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import CatalogFilters from '@/components/CatalogFilters.vue'
import HeroSection from '@/components/HeroSection.vue'
import ProductDetailModal from '@/components/ProductDetailModal.vue'
import ProductGrid from '@/components/ProductGrid.vue'
import SharedOrderModal from '@/components/SharedOrderModal.vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { useIntro } from '@/composables/useIntro'
import { CATEGORY_MAP, PRODUCT_CATEGORIES, PRODUCT_MAP, PRODUCTS } from '@/data/products'
import type { CartItem, Product, ProductCategoryId, SortOption } from '@/types/catalog'
import { normalizeText, parseOrderItemsParam } from '@/utils/whatsapp'

const searchQuery = ref('')
const selectedCategory = ref<'all' | ProductCategoryId>('all')
const sortBy = ref<SortOption>('featured')
const selectedProduct = ref<Product | null>(null)
const selectedProductQty = ref(1)
const sharedOrderItems = ref<CartItem[]>([])
const sharedOrderCustomer = ref('')
const catalogSectionRef = ref<HTMLElement | null>(null)
const { isIntroRevealed, completeIntro } = useIntro()
let ctx: gsap.Context | undefined

function clearShareQueryParams() {
  if (typeof window === 'undefined' || typeof window.history?.replaceState !== 'function') return
  const url = new URL(window.location.href)
  const hadShareParams =
    url.searchParams.has('producto') ||
    url.searchParams.has('qty') ||
    url.searchParams.has('pedido') ||
    url.searchParams.has('cliente')
  if (!hadShareParams) return

  url.searchParams.delete('producto')
  url.searchParams.delete('qty')
  url.searchParams.delete('pedido')
  url.searchParams.delete('cliente')
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
}

function handleOpenDetail(product: Product) {
  selectedProductQty.value = 1
  selectedProduct.value = product
}

function handleCloseDetail() {
  selectedProduct.value = null
  selectedProductQty.value = 1
  clearShareQueryParams()
}

function handleCloseSharedOrder() {
  sharedOrderItems.value = []
  sharedOrderCustomer.value = ''
  clearShareQueryParams()
}

onMounted(() => {
  if (typeof window === 'undefined') return
  const params = new URLSearchParams(window.location.search)

  const productId = params.get('producto')?.trim()
  if (productId && PRODUCT_MAP[productId]) {
    const qtyParam = Number(params.get('qty'))
    selectedProductQty.value = Number.isFinite(qtyParam) && qtyParam > 0 ? Math.floor(qtyParam) : 1
    selectedProduct.value = PRODUCT_MAP[productId]
    completeIntro()
    return
  }

  const orderParam = params.get('pedido')?.trim()
  if (orderParam) {
    const parsed = parseOrderItemsParam(orderParam, PRODUCTS)
    if (parsed.length > 0) {
      sharedOrderItems.value = parsed
      sharedOrderCustomer.value = params.get('cliente')?.trim() ?? ''
      completeIntro()
    }
  }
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

const categoryCounts = computed<Record<ProductCategoryId, number>>(() => {
  const counts: Record<ProductCategoryId, number> = {
    velas: 0,
    accesorios: 0,
    skincare: 0,
    hogar: 0,
  }
  for (const product of PRODUCTS) {
    counts[product.type] += 1
  }
  return counts
})

const filteredProducts = computed<Product[]>(() => {
  const normalizedQuery = normalizeText(searchQuery.value)

  const matching = PRODUCTS.filter((product) => {
    const matchesCategory =
      selectedCategory.value === 'all' || product.type === selectedCategory.value

    if (!matchesCategory) return false
    if (!normalizedQuery) return true

    const categoryLabel = CATEGORY_MAP[product.type].label
    const searchable = normalizeText(
      `${product.title} ${product.shortDescription} ${product.fullDescription} ${categoryLabel}`,
    )
    return searchable.includes(normalizedQuery)
  })

  if (sortBy.value === 'price-asc') {
    return [...matching].sort((a, b) => a.price - b.price)
  }

  if (sortBy.value === 'price-desc') {
    return [...matching].sort((a, b) => b.price - a.price)
  }

  return [...matching].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)))
})

const hasActiveFilters = computed(
  () =>
    searchQuery.value.trim() !== '' ||
    selectedCategory.value !== 'all' ||
    sortBy.value !== 'featured',
)

function resetFilters() {
  searchQuery.value = ''
  selectedCategory.value = 'all'
  sortBy.value = 'featured'
}
</script>

<template>
  <div class="catalog-page">
    <HeroSection :total-products="PRODUCTS.length" :total-categories="PRODUCT_CATEGORIES.length" />

    <section
      id="catalogo"
      ref="catalogSectionRef"
      class="catalog-section"
      :class="{ 'is-intro-hidden': !isIntroRevealed }"
    >
      <div class="container catalog-section__inner">
        <div class="catalog-heading">
          <div>
            <span class="catalog-heading__eyebrow">Colección Artesanal</span>
            <h2 class="catalog-heading__title">Explora por categoría</h2>
          </div>
          <p class="catalog-heading__hint">
            Añade varios productos al carrito o solicita un artículo directo por WhatsApp.
          </p>
        </div>

        <CatalogFilters
          v-model:search-query="searchQuery"
          v-model:selected-category="selectedCategory"
          v-model:sort-by="sortBy"
          :categories="PRODUCT_CATEGORIES"
          :category-counts="categoryCounts"
          :total-products="PRODUCTS.length"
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
      @close="handleCloseDetail"
    />

    <SharedOrderModal
      :items="sharedOrderItems"
      :customer-name="sharedOrderCustomer"
      @close="handleCloseSharedOrder"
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
