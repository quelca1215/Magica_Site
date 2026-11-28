<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { storeConfig } from '@/config/store'
import { resolveCategoryLabel } from '@/data/products'
import { useCartStore } from '@/stores/cart'
import { useCatalogStore } from '@/stores/catalog'
import { getEffectivePrice, type CartItem } from '@/types/catalog'
import { downloadBlob, generateOrderCardBlob } from '@/utils/orderCardCanvas'
import { formatPrice } from '@/utils/whatsapp'

interface Props {
  items: CartItem[]
  customerName?: string
}

const props = withDefaults(defineProps<Props>(), {
  customerName: '',
})

const emit = defineEmits<{
  close: []
}>()

const cart = useCartStore()
const catalog = useCatalogStore()
const panelRef = ref<HTMLElement | null>(null)
const trackRef = ref<HTMLElement | null>(null)
const activeSlide = ref(0)
const viewMode = ref<'carousel' | 'list'>('carousel')
const isExporting = ref(false)
let modalCtx: gsap.Context | undefined

const isOpen = computed(() => props.items.length > 0)
const totalItems = computed(() => props.items.reduce((sum, item) => sum + item.quantity, 0))
const totalAmount = computed(() =>
  props.items.reduce((sum, item) => sum + getEffectivePrice(item.product) * item.quantity, 0),
)

function scrollToSlide(index: number) {
  const clamped = Math.max(0, Math.min(props.items.length - 1, index))
  activeSlide.value = clamped
  if (!trackRef.value) return
  trackRef.value.scrollTo({
    left: clamped * trackRef.value.clientWidth,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  })
}

function handleTrackScroll() {
  if (!trackRef.value || trackRef.value.clientWidth === 0) return
  const index = Math.round(trackRef.value.scrollLeft / trackRef.value.clientWidth)
  if (index !== activeSlide.value) {
    activeSlide.value = Math.max(0, Math.min(props.items.length - 1, index))
  }
}

function loadIntoCart() {
  cart.clearCart()
  for (const item of props.items) {
    cart.addItem(item.product, item.quantity)
  }
  if (props.customerName) {
    cart.customerName = props.customerName
  }
  emit('close')
  cart.openCart()
}

async function handleDownloadCard() {
  if (isExporting.value || props.items.length === 0) return
  isExporting.value = true
  try {
    const blob = await generateOrderCardBlob(props.items, totalAmount.value, {
      customerName: props.customerName,
    })
    downloadBlob(blob, 'pedido-magica.png')
  } finally {
    isExporting.value = false
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (!isOpen.value) return
  if (event.key === 'Escape') {
    emit('close')
  } else if (viewMode.value === 'carousel' && props.items.length > 1) {
    if (event.key === 'ArrowRight') scrollToSlide(activeSlide.value + 1)
    if (event.key === 'ArrowLeft') scrollToSlide(activeSlide.value - 1)
  }
}

watch(isOpen, async (open) => {
  if (typeof document !== 'undefined') {
    document.body.style.overflow = open ? 'hidden' : ''
  }
  if (open) {
    activeSlide.value = 0
    viewMode.value = 'carousel'
    await nextTick()
    if (panelRef.value && !prefersReducedMotion()) {
      modalCtx?.revert()
      modalCtx = gsap.context(() => {
        gsap.fromTo(
          panelRef.value,
          { opacity: 0, scale: 0.95, y: 18 },
          {
            opacity: 1,
            scale: 1,
            y: 0,
            duration: 0.3,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          },
        )
      })
    }
  }
})

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', handleKeydown)
}

onUnmounted(() => {
  modalCtx?.revert()
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeydown)
  }
  if (typeof document !== 'undefined' && !cart.isOpen) {
    document.body.style.overflow = ''
  }
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="shared-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shared-order-title"
      @click.self="emit('close')"
    >
      <div ref="panelRef" class="shared-panel">
        <div class="shared-grabber" aria-hidden="true"></div>

        <div class="shared-header">
          <div>
            <span class="shared-eyebrow">{{ storeConfig.brandName }} · Pedido visual</span>
            <h2 id="shared-order-title" class="shared-title">
              {{ items.length === 1 ? '1 producto solicitado' : `${items.length} tarjetas (${totalItems} u.)` }}
            </h2>
            <p v-if="customerName" class="shared-customer">Cliente: {{ customerName }}</p>
          </div>

          <button
            type="button"
            class="shared-close"
            aria-label="Cerrar resumen de pedido"
            @click="emit('close')"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div class="shared-body">
          <div v-if="items.length > 1" class="view-switch" role="tablist">
            <button
              type="button"
              role="tab"
              class="view-switch__btn"
              :class="{ 'is-active': viewMode === 'carousel' }"
              :aria-selected="viewMode === 'carousel'"
              @click="viewMode = 'carousel'"
            >
              Carrusel de tarjetas
            </button>
            <button
              type="button"
              role="tab"
              class="view-switch__btn"
              :class="{ 'is-active': viewMode === 'list' }"
              :aria-selected="viewMode === 'list'"
              @click="viewMode = 'list'"
            >
              Lista completa
            </button>
          </div>

          <!-- Modo Carrusel Deslizable -->
          <div v-if="viewMode === 'carousel'" class="order-carousel">
            <div ref="trackRef" class="order-carousel__track" @scroll.passive="handleTrackScroll">
              <article
                v-for="(item, idx) in items"
                :key="item.product.id"
                class="order-slide"
              >
                <div class="order-card">
                  <div class="order-card__media">
                    <img
                      :src="item.product.image"
                      :alt="item.product.title"
                      class="order-card__img"
                    />
                    <span class="order-card__qty tabular-nums">Cantidad ×{{ item.quantity }}</span>
                    <span v-if="items.length > 1" class="order-card__counter tabular-nums">
                      {{ idx + 1 }} / {{ items.length }}
                    </span>
                  </div>

                  <div class="order-card__body">
                    <span class="order-card__cat">
                      {{ resolveCategoryLabel(item.product, catalog.categories) }}
                      <template v-if="item.product.subcategoryName">
                        · {{ item.product.subcategoryName }}
                      </template>
                    </span>
                    <h3 class="order-card__title">{{ item.product.title }}</h3>
                    <p class="order-card__desc">{{ item.product.shortDescription }}</p>

                    <div class="order-card__price-row">
                      <span class="order-card__unit tabular-nums">
                        {{ formatPrice(getEffectivePrice(item.product)) }} c/u
                      </span>
                      <strong class="order-card__subtotal tabular-nums">
                        {{ formatPrice(getEffectivePrice(item.product) * item.quantity) }}
                      </strong>
                    </div>
                  </div>
                </div>
              </article>
            </div>

            <template v-if="items.length > 1">
              <button
                type="button"
                class="carousel-arrow carousel-arrow--prev"
                :disabled="activeSlide === 0"
                aria-label="Tarjeta anterior"
                @click="scrollToSlide(activeSlide - 1)"
              >
                ‹
              </button>
              <button
                type="button"
                class="carousel-arrow carousel-arrow--next"
                :disabled="activeSlide === items.length - 1"
                aria-label="Siguiente tarjeta"
                @click="scrollToSlide(activeSlide + 1)"
              >
                ›
              </button>

              <div class="carousel-dots" role="tablist" aria-label="Indicadores de tarjeta">
                <button
                  v-for="(item, idx) in items"
                  :key="item.product.id"
                  type="button"
                  class="carousel-dot"
                  :class="{ 'is-active': idx === activeSlide }"
                  :aria-label="`Ver ${item.product.title}`"
                  @click="scrollToSlide(idx)"
                ></button>
              </div>
            </template>
          </div>

          <!-- Modo Lista Completa -->
          <ul v-else class="shared-list">
            <li v-for="item in items" :key="item.product.id" class="shared-item">
              <img :src="item.product.image" :alt="item.product.title" class="shared-item__img" />
              <div class="shared-item__body">
                <span class="shared-item__cat">
                  {{ resolveCategoryLabel(item.product, catalog.categories) }}
                </span>
                <h3 class="shared-item__title">{{ item.product.title }}</h3>
                <div class="shared-item__meta">
                  <span class="shared-item__qty tabular-nums">×{{ item.quantity }}</span>
                  <span class="shared-item__unit tabular-nums">
                    {{ formatPrice(getEffectivePrice(item.product)) }} c/u
                  </span>
                  <strong class="shared-item__subtotal tabular-nums">
                    {{ formatPrice(getEffectivePrice(item.product) * item.quantity) }}
                  </strong>
                </div>
              </div>
            </li>
          </ul>
        </div>

        <div class="shared-footer">
          <div class="shared-total-row">
            <span>Total estimado ({{ totalItems }} {{ totalItems === 1 ? 'u.' : 'u.' }})</span>
            <strong class="shared-total-value tabular-nums">{{ formatPrice(totalAmount) }}</strong>
          </div>

          <div class="shared-actions">
            <button type="button" class="shared-btn-primary" @click="loadIntoCart">
              Cargar al carrito
            </button>

            <button
              type="button"
              class="shared-btn-secondary"
              :disabled="isExporting"
              @click="handleDownloadCard"
            >
              {{ isExporting ? 'Generando...' : 'Descargar PNG' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.shared-overlay {
  position: fixed;
  inset: 0;
  z-index: 65;
  padding: 1rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(74, 78, 105, 0.5);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.shared-panel {
  width: 100%;
  max-width: 500px;
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  border-radius: 26px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-modal);
  overflow: hidden;
}

.shared-grabber {
  display: none;
  width: 44px;
  height: 5px;
  border-radius: var(--radius-pill);
  background: rgba(74, 78, 105, 0.22);
  margin: 0.6rem auto 0;
}

.shared-header {
  padding: 1.1rem 1.35rem;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  background: var(--color-2);
}

.shared-eyebrow {
  display: inline-block;
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--color-5);
  background: var(--color-3);
  padding: 0.16rem 0.6rem;
  border-radius: var(--radius-pill);
  margin-bottom: 0.3rem;
}

.shared-title {
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.shared-customer {
  margin-top: 0.2rem;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-secondary);
}

.shared-close {
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--color-1);
  border: 1px solid var(--border-subtle);
  color: var(--ink-primary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.2s ease;
}

.shared-close:hover {
  background: var(--color-3);
  color: var(--color-5);
}

.shared-body {
  flex: 1;
  overflow-y: auto;
  padding: 1rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.view-switch {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
  padding: 0.28rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  border: 1px solid var(--border-subtle);
}

.view-switch__btn {
  height: 34px;
  border-radius: var(--radius-pill);
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink-secondary);
  transition:
    background-color 0.2s ease,
    color 0.2s ease;
}

.view-switch__btn.is-active {
  background: var(--color-5);
  color: var(--color-1);
}

.order-carousel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.order-carousel__track {
  display: flex;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}

.order-carousel__track::-webkit-scrollbar {
  display: none;
}

.order-slide {
  flex: 0 0 100%;
  scroll-snap-align: center;
  padding: 0.15rem;
}

.order-card {
  border-radius: 22px;
  background: var(--bg-canvas);
  border: 1px solid var(--border-subtle);
  overflow: hidden;
  box-shadow: var(--shadow-card);
}

.order-card__media {
  position: relative;
  aspect-ratio: 4 / 3;
  background: var(--bg-image);
  overflow: hidden;
}

.order-card__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.order-card__qty {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  padding: 0.3rem 0.75rem;
  border-radius: var(--radius-pill);
  background: var(--color-5);
  color: var(--color-1);
  font-size: 0.78rem;
  font-weight: 700;
  box-shadow: 0 6px 14px rgba(84, 40, 131, 0.28);
}

.order-card__counter {
  position: absolute;
  top: 0.75rem;
  left: 0.75rem;
  padding: 0.25rem 0.65rem;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(8px);
  color: var(--color-5);
  font-size: 0.74rem;
  font-weight: 700;
}

.order-card__body {
  padding: 1rem 1.15rem 1.15rem;
  background: var(--bg-surface);
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.order-card__cat {
  align-self: flex-start;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  background: var(--color-3);
  color: var(--color-5);
  padding: 0.16rem 0.58rem;
  border-radius: var(--radius-pill);
}

.order-card__title {
  font-size: 1.12rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.order-card__desc {
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--ink-secondary);
}

.order-card__price-row {
  margin-top: 0.4rem;
  padding-top: 0.65rem;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.order-card__unit {
  font-size: 0.84rem;
  color: var(--ink-muted);
}

.order-card__subtotal {
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.carousel-arrow {
  position: absolute;
  top: 34%;
  transform: translateY(-50%);
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid var(--border-subtle);
  color: var(--color-5);
  font-size: 1.45rem;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 16px rgba(74, 78, 105, 0.16);
}

.carousel-arrow:disabled {
  opacity: 0.3;
  cursor: default;
}

.carousel-arrow--prev {
  left: 0.55rem;
}

.carousel-arrow--next {
  right: 0.55rem;
}

.carousel-dots {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
}

.carousel-dot {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-pill);
  background: rgba(84, 40, 131, 0.22);
  transition:
    width 0.2s ease,
    background-color 0.2s ease;
}

.carousel-dot.is-active {
  width: 24px;
  background: var(--color-5);
}

.shared-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.shared-item {
  display: flex;
  gap: 0.85rem;
  padding: 0.7rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
}

.shared-item__img {
  width: 72px;
  height: 72px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  flex-shrink: 0;
}

.shared-item__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.shared-item__cat {
  font-size: 0.66rem;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--ink-muted);
}

.shared-item__title {
  font-size: 0.94rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.shared-item__meta {
  margin-top: auto;
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
}

.shared-item__qty {
  font-size: 0.76rem;
  font-weight: 700;
  padding: 0.1rem 0.48rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
}

.shared-item__unit {
  font-size: 0.76rem;
  color: var(--ink-muted);
}

.shared-item__subtotal {
  margin-left: auto;
  font-size: 0.96rem;
  color: var(--ink-primary);
}

.shared-footer {
  padding: 1rem 1.25rem calc(1.15rem + env(safe-area-inset-bottom));
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.shared-total-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 0.92rem;
  color: var(--ink-secondary);
}

.shared-total-value {
  font-size: 1.35rem;
  color: var(--ink-primary);
}

.shared-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem;
}

.shared-btn-primary {
  height: 44px;
  padding: 0 1rem;
  border-radius: var(--radius-pill);
  background: var(--color-5);
  color: var(--color-1);
  font-size: 0.86rem;
  font-weight: 600;
  transition: background-color 0.2s ease;
}

.shared-btn-primary:hover {
  background: var(--color-4);
  color: var(--color-5);
}

.shared-btn-secondary {
  height: 44px;
  padding: 0 1rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--color-2);
  color: var(--color-5);
  font-size: 0.86rem;
  font-weight: 600;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease;
}

.shared-btn-secondary:hover:not(:disabled) {
  border-color: var(--color-4);
  background: var(--color-3);
}

@media (max-width: 580px) {
  .shared-overlay {
    padding: 0;
    align-items: flex-end;
  }

  .shared-panel {
    max-height: 92vh;
    border-radius: 24px 24px 0 0;
  }

  .shared-grabber {
    display: block;
  }
}
</style>
