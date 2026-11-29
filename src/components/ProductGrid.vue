<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import ProductCard from '@/components/ProductCard.vue'
import { gsap, prefersReducedMotion, setupScrollReveal } from '@/composables/useGsap'
import { useIntro } from '@/composables/useIntro'
import type { Product } from '@/types/catalog'

interface Props {
  products: Product[]
  hasActiveFilters: boolean
}

const props = defineProps<Props>()

const emit = defineEmits<{
  openDetail: [product: Product, variantSlug?: string]
  resetFilters: []
}>()

const gridRef = ref<HTMLElement | null>(null)
const { isIntroRevealed } = useIntro()
let cleanupReveal: (() => void) | undefined

function initCardAnimations(isFilterChange = false) {
  cleanupReveal?.()
  if (!gridRef.value || prefersReducedMotion()) return

  const cards = gridRef.value.querySelectorAll('.product-card-slot')
  if (cards.length === 0) return

  if (isFilterChange) {
    gsap.killTweensOf(cards)
    gsap.fromTo(
      cards,
      { opacity: 0, y: 22, scale: 0.96 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.44,
        stagger: 0.04,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      },
    )
    return
  }

  // Animación en cascada a medida que las tarjetas aparecen en pantalla al hacer scroll
  cleanupReveal = setupScrollReveal(cards, {
    distance: 28,
    duration: 0.5,
    scale: 0.96,
    stagger: 0.05,
    rootMargin: '0px 0px -30px 0px',
  })
}

onMounted(() => {
  if (isIntroRevealed.value || prefersReducedMotion()) {
    initCardAnimations(false)
  }
})

watch(isIntroRevealed, async (revealed) => {
  if (revealed) {
    await nextTick()
    initCardAnimations(false)
  }
})

watch(
  () => props.products.map((item) => item.id).join(','),
  async () => {
    await nextTick()
    initCardAnimations(true)
  },
)

onUnmounted(() => {
  cleanupReveal?.()
})
</script>

<template>
  <div v-if="products.length > 0" ref="gridRef" class="product-grid">
    <div v-for="(product, index) in products" :key="product.id" class="product-card-slot">
      <ProductCard
        :product="product"
        :priority="index < 4"
        @open-detail="(product, variantSlug) => emit('openDetail', product, variantSlug)"
      />
    </div>
  </div>

  <div v-else class="empty-state">
    <div class="empty-state__icon" aria-hidden="true">
      <svg
        width="32"
        height="32"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
        <path d="m9 9 4 4" />
        <path d="m13 9-4 4" />
      </svg>
    </div>
    <h3 class="empty-state__title">No encontramos coincidencias</h3>
    <p class="empty-state__text">
      Prueba con otro término de búsqueda o selecciona otra categoría para explorar el catálogo.
    </p>
    <button
      v-if="hasActiveFilters"
      type="button"
      class="empty-state__btn"
      @click="emit('resetFilters')"
    >
      Limpiar búsqueda y filtros
    </button>
  </div>
</template>

<style scoped>
.product-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1.35rem;
}

.product-card-slot {
  display: flex;
}

.product-card-slot > :deep(*) {
  width: 100%;
}

@media (max-width: 1140px) {
  .product-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 1.15rem;
  }
}

@media (max-width: 820px) {
  .product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1rem;
  }
}

@media (max-width: 540px) {
  .product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }
}

@media (max-width: 330px) {
  .product-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 3.5rem 1.5rem;
  background: var(--bg-surface);
  border-radius: var(--radius-lg);
  border: 1px dashed var(--border-accent);
  gap: 0.85rem;
  margin: 1rem 0;
}

.empty-state__icon {
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: var(--color-2);
  color: var(--color-5);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-subtle);
}

.empty-state__title {
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.empty-state__text {
  font-size: 0.92rem;
  max-width: 440px;
  color: var(--ink-secondary);
  line-height: 1.55;
}

.empty-state__btn {
  margin-top: 0.5rem;
  padding: 0.65rem 1.35rem;
  border-radius: var(--radius-pill);
  background: var(--color-5);
  color: var(--color-1);
  font-size: 0.88rem;
  font-weight: 600;
  transition:
    background-color 0.2s ease,
    transform 0.15s ease;
}

.empty-state__btn:hover {
  background: var(--color-4);
  color: var(--color-5);
  transform: translateY(-1px);
}

.empty-state__btn:active {
  transform: scale(0.97);
}
</style>
