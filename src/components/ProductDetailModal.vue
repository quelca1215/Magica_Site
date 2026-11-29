<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { resolveCategoryLabel } from '@/data/products'
import { useCartStore } from '@/stores/cart'
import { useCatalogStore } from '@/stores/catalog'
import {
  getDiscountPercent,
  getEffectivePrice,
  getProductImages,
  type Product,
} from '@/types/catalog'
import { buildCardOnlyWhatsAppUrl, formatPrice } from '@/utils/whatsapp'

interface Props {
  product: Product | null
  initialQuantity?: number
}

const props = withDefaults(defineProps<Props>(), {
  initialQuantity: 1,
})

const emit = defineEmits<{
  close: []
}>()

const cart = useCartStore()
const catalog = useCatalogStore()
const quantity = ref(1)
const activeImageIdx = ref(0)
const panelRef = ref<HTMLElement | null>(null)
let modalCtx: gsap.Context | undefined

const categoryLabel = computed(() =>
  props.product ? resolveCategoryLabel(props.product, catalog.categories) : null,
)
const productImages = computed(() => (props.product ? getProductImages(props.product) : []))
const activeImageUrl = computed(
  () => productImages.value[activeImageIdx.value] ?? props.product?.image ?? '',
)
const effectivePrice = computed(() => (props.product ? getEffectivePrice(props.product) : 0))
const discountPercent = computed(() => (props.product ? getDiscountPercent(props.product) : null))
const isOutOfStock = computed(() => (props.product ? props.product.stockQuantity <= 0 : false))

function selectImage(idx: number) {
  if (productImages.value.length === 0) return
  activeImageIdx.value =
    (idx + productImages.value.length) % productImages.value.length
}

const directCardWhatsAppUrl = computed(() => {
  if (!props.product) return '#'
  return buildCardOnlyWhatsAppUrl([{ product: props.product, quantity: quantity.value }])
})

function addAndClose() {
  if (!props.product) return
  cart.addItem(props.product, quantity.value)
  emit('close')
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && props.product) {
    emit('close')
  }
}

watch(
  () => props.product,
  async (current) => {
    if (typeof document !== 'undefined') {
      document.body.style.overflow = current ? 'hidden' : ''
    }

    if (current) {
      const maxStock = Math.max(1, current.stockQuantity || 1)
      quantity.value = Math.min(maxStock, Math.max(1, props.initialQuantity || 1))
      activeImageIdx.value = 0
      await nextTick()
      if (panelRef.value && !prefersReducedMotion()) {
        modalCtx?.revert()
        modalCtx = gsap.context(() => {
          gsap.fromTo(
            panelRef.value,
            { opacity: 0, scale: 0.94, y: 16 },
            {
              opacity: 1,
              scale: 1,
              y: 0,
              duration: 0.28,
              ease: 'power3.out',
              clearProps: 'transform,opacity',
            },
          )
        })
      }
    }
  },
)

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
      v-if="product"
      class="modal-overlay"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="`modal-title-${product.id}`"
      @click.self="emit('close')"
    >
      <div ref="panelRef" class="modal-panel">
        <div class="modal-grabber" aria-hidden="true"></div>

        <button
          type="button"
          class="modal-close"
          aria-label="Cerrar detalle del producto"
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

        <div class="modal-grid">
          <div class="modal-media-col">
            <div class="modal-media">
              <img :src="activeImageUrl" :alt="product.title" class="modal-media__img" />

              <template v-if="productImages.length > 1">
                <button
                  type="button"
                  class="gallery-arrow gallery-arrow--prev"
                  aria-label="Foto anterior"
                  @click="selectImage(activeImageIdx - 1)"
                >
                  ‹
                </button>
                <button
                  type="button"
                  class="gallery-arrow gallery-arrow--next"
                  aria-label="Siguiente foto"
                  @click="selectImage(activeImageIdx + 1)"
                >
                  ›
                </button>
                <span class="gallery-counter tabular-nums">
                  {{ activeImageIdx + 1 }} / {{ productImages.length }}
                </span>
              </template>
            </div>

            <div
              v-if="productImages.length > 1"
              class="modal-thumbs"
              role="group"
              aria-label="Galería de fotos del producto"
            >
              <button
                v-for="(imgUrl, idx) in productImages"
                :key="`${imgUrl}-${idx}`"
                type="button"
                class="modal-thumb"
                :class="{ 'is-active': idx === activeImageIdx }"
                :aria-label="`Ver foto ${idx + 1} de ${product.title}`"
                @click="selectImage(idx)"
              >
                <img :src="imgUrl" :alt="`${product.title} miniatura ${idx + 1}`" />
              </button>
            </div>
          </div>

          <div class="modal-body">
            <div class="modal-badges">
              <span v-if="categoryLabel" class="type-chip">
                {{ categoryLabel }}
              </span>
              <span v-if="product.subcategoryName" class="sub-chip">
                {{ product.subcategoryName }}
              </span>
              <span v-if="product.isOnSale" class="modal-badge-offer">
                {{ discountPercent ? `-${discountPercent}% OFERTA` : product.offerLabel || 'Oferta' }}
              </span>
              <span v-else-if="product.badge" class="modal-badge-note">{{ product.badge }}</span>
            </div>

            <h2 :id="`modal-title-${product.id}`" class="modal-title">{{ product.title }}</h2>

            <div class="modal-price-block">
              <span v-if="product.isOnSale" class="modal-old-price tabular-nums">
                {{ formatPrice(product.price) }}
              </span>
              <p class="modal-price tabular-nums" :class="{ 'modal-price--offer': product.isOnSale }">
                {{ formatPrice(effectivePrice) }}
              </p>
            </div>

            <p class="modal-stock tabular-nums" :class="{ 'is-empty': isOutOfStock }">
              {{
                isOutOfStock
                  ? 'Producto actualmente agotado'
                  : `Stock disponible: ${product.stockQuantity} ${product.stockQuantity === 1 ? 'unidad' : 'unidades'}`
              }}
            </p>

            <p class="modal-description">{{ product.fullDescription }}</p>

            <div v-if="!isOutOfStock" class="modal-qty-row">
              <span class="modal-qty-label">Cantidad</span>
              <div class="qty-picker">
                <button
                  type="button"
                  class="qty-picker__btn"
                  aria-label="Disminuir cantidad"
                  @click="quantity = Math.max(1, quantity - 1)"
                >
                  −
                </button>
                <span class="qty-picker__value tabular-nums">{{ quantity }}</span>
                <button
                  type="button"
                  class="qty-picker__btn"
                  :disabled="quantity >= product.stockQuantity"
                  aria-label="Aumentar cantidad"
                  @click="quantity = Math.min(product.stockQuantity, quantity + 1)"
                >
                  +
                </button>
              </div>
            </div>

            <div class="modal-actions">
              <button
                type="button"
                class="modal-btn-primary"
                :disabled="isOutOfStock"
                @click="addAndClose"
              >
                <template v-if="isOutOfStock">Producto agotado</template>
                <template v-else>
                  <span>Agregar al carrito</span>
                  <span class="modal-btn-primary__dot" aria-hidden="true">·</span>
                  <span class="tabular-nums">{{ formatPrice(effectivePrice * quantity) }}</span>
                </template>
              </button>

              <a
                v-if="!isOutOfStock"
                :href="directCardWhatsAppUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="modal-btn-whatsapp"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path
                    d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"
                  />
                </svg>
                <span>Comprar solo este producto</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 70;
  padding: 1rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(74, 78, 105, 0.45);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.modal-panel {
  position: relative;
  width: 100%;
  max-width: 780px;
  max-height: 90vh;
  overflow-y: auto;
  border-radius: 26px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-modal);
}

.modal-grabber {
  display: none;
  width: 44px;
  height: 5px;
  border-radius: var(--radius-pill);
  background: rgba(74, 78, 105, 0.22);
  margin: 0.65rem auto 0;
}

.modal-close {
  position: absolute;
  top: 1rem;
  right: 1rem;
  z-index: 5;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid var(--border-subtle);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-primary);
  box-shadow: 0 4px 12px rgba(74, 78, 105, 0.12);
  transition:
    background-color 0.2s ease,
    color 0.2s ease,
    transform 0.15s ease;
}

.modal-close:hover {
  background: var(--color-3);
  color: var(--color-5);
  transform: scale(1.05);
}

.modal-close:active {
  transform: scale(0.95);
}

.modal-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
}

.modal-media-col {
  display: flex;
  flex-direction: column;
  background: var(--bg-image);
}

.modal-media {
  position: relative;
  flex: 1;
  background: var(--bg-image);
  aspect-ratio: 1 / 1;
  overflow: hidden;
}

.modal-media__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.gallery-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid var(--border-subtle);
  color: var(--color-5);
  font-size: 1.4rem;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 12px rgba(74, 78, 105, 0.16);
}

.gallery-arrow:hover {
  background: var(--color-3);
}

.gallery-arrow--prev {
  left: 0.65rem;
}

.gallery-arrow--next {
  right: 0.65rem;
}

.gallery-counter {
  position: absolute;
  bottom: 0.65rem;
  right: 0.65rem;
  padding: 0.2rem 0.55rem;
  border-radius: var(--radius-pill);
  background: rgba(84, 40, 131, 0.78);
  color: #ffffff;
  font-size: 0.7rem;
  font-weight: 700;
}

.modal-thumbs {
  display: flex;
  gap: 0.5rem;
  padding: 0.65rem 0.75rem;
  background: var(--color-2);
  border-top: 1px solid var(--border-subtle);
}

.modal-thumb {
  width: 56px;
  height: 56px;
  border-radius: 10px;
  overflow: hidden;
  border: 2px solid transparent;
  opacity: 0.7;
  transition:
    opacity 0.18s ease,
    border-color 0.18s ease,
    transform 0.15s ease;
}

.modal-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.modal-thumb.is-active {
  border-color: var(--color-5);
  opacity: 1;
}

.modal-body {
  padding: 2rem 2.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.modal-badges {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.type-chip {
  display: inline-flex;
  padding: 0.22rem 0.65rem;
  border-radius: var(--radius-pill);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  background: var(--color-2);
  color: var(--color-5);
}

.modal-badge-note {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--color-5);
  background: var(--color-3);
  padding: 0.2rem 0.6rem;
  border-radius: var(--radius-pill);
}

.sub-chip {
  display: inline-flex;
  padding: 0.2rem 0.58rem;
  border-radius: var(--radius-pill);
  font-size: 0.7rem;
  font-weight: 700;
  background: rgba(195, 177, 225, 0.32);
  color: var(--color-5);
}

.modal-badge-offer {
  font-size: 0.72rem;
  font-weight: 800;
  color: #ffffff;
  background: #d9467a;
  padding: 0.2rem 0.65rem;
  border-radius: var(--radius-pill);
}

.modal-price-block {
  display: flex;
  align-items: baseline;
  gap: 0.65rem;
}

.modal-old-price {
  font-size: 1.05rem;
  color: var(--ink-muted);
  text-decoration: line-through;
}

.modal-price--offer {
  color: #c72c64;
}

.modal-stock {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-secondary);
}

.modal-stock.is-empty {
  color: #a62639;
  font-weight: 700;
}

.modal-title {
  font-size: 1.55rem;
  font-weight: 700;
  line-height: 1.22;
  color: var(--ink-primary);
}

.modal-price {
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.modal-description {
  font-size: 0.94rem;
  line-height: 1.6;
  color: var(--ink-secondary);
}

.modal-qty-row {
  margin-top: auto;
  padding-top: 0.75rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--border-subtle);
}

.modal-qty-label {
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--ink-secondary);
}

.qty-picker {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.25rem 0.4rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
}

.qty-picker__btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--ink-primary);
  transition: background-color 0.15s ease;
}

.qty-picker__btn:hover {
  background: var(--color-3);
  color: var(--color-5);
}

.qty-picker__btn:active {
  transform: scale(0.92);
}

.qty-picker__value {
  min-width: 24px;
  text-align: center;
  font-weight: 700;
}

.modal-actions {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  margin-top: 0.35rem;
}

.modal-btn-primary {
  height: 48px;
  border-radius: var(--radius-pill);
  background: var(--color-5);
  color: var(--color-1);
  font-size: 0.94rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  transition:
    background-color 0.2s ease,
    transform 0.15s ease;
}

.modal-btn-primary:hover {
  background: var(--color-4);
  color: var(--color-5);
  transform: translateY(-1px);
}

.modal-btn-primary:active {
  transform: scale(0.98);
}

.modal-btn-primary__dot {
  opacity: 0.6;
}

.modal-btn-whatsapp {
  height: 46px;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
  font-size: 0.92rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  transition:
    background-color 0.2s ease,
    transform 0.15s ease;
}

.modal-btn-whatsapp:hover {
  background: var(--color-4);
  color: var(--color-5);
  transform: translateY(-1px);
}

.modal-btn-whatsapp:active {
  transform: scale(0.98);
}

.modal-secondary-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.modal-btn-secondary {
  flex: 1 1 160px;
  min-height: 38px;
  padding: 0.45rem 0.85rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--color-2);
  color: var(--color-5);
  font-size: 0.8rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease;
}

.modal-btn-secondary:hover:not(:disabled) {
  border-color: var(--color-4);
  background: var(--color-3);
}

.modal-btn-secondary:disabled {
  opacity: 0.65;
  cursor: wait;
}

/* Bottom Sheet Mode for Mobile */
@media (max-width: 680px) {
  .modal-overlay {
    padding: 0;
    align-items: flex-end;
  }

  .modal-panel {
    max-height: 88vh;
    border-radius: 24px 24px 0 0;
    border-bottom: 0;
  }

  .modal-grabber {
    display: block;
  }

  .modal-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .modal-media {
    aspect-ratio: 16 / 11;
  }

  .modal-body {
    padding: 1.25rem 1.25rem calc(1.25rem + env(safe-area-inset-bottom));
  }

  .modal-title {
    font-size: 1.35rem;
  }

  .modal-price {
    font-size: 1.35rem;
  }

  .modal-actions {
    position: sticky;
    bottom: 0;
    background: var(--bg-surface);
    padding-top: 0.75rem;
    padding-bottom: 0.25rem;
    border-top: 1px solid var(--border-subtle);
  }
}
</style>
