<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { resolveCategoryLabel } from '@/data/products'
import { useCartStore } from '@/stores/cart'
import { useCatalogStore } from '@/stores/catalog'
import {
  getAvailableStock,
  getDefaultVariant,
  getDiscountPercent,
  getEffectivePrice,
  getProductImages,
  type Product,
  type ProductVariant,
} from '@/types/catalog'
import { buildCardOnlyWhatsAppUrl, formatPrice } from '@/utils/whatsapp'

interface Props {
  product: Product | null
  initialQuantity?: number
  initialVariantSlug?: string | null
  readonly?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  initialQuantity: 1,
  initialVariantSlug: null,
  readonly: false,
})

const emit = defineEmits<{
  close: []
}>()

interface GallerySlide {
  url: string
  variant: ProductVariant | null
}

const cart = useCartStore()
const catalog = useCatalogStore()
const quantity = ref(1)
const activeImageIdx = ref(0)
const selectedVariantSlug = ref<string | null>(null)
const panelRef = ref<HTMLElement | null>(null)
let modalCtx: gsap.Context | undefined

const variants = computed<ProductVariant[]>(() => props.product?.variants ?? [])
const selectedVariant = computed<ProductVariant | null>(() => {
  if (!props.product || variants.value.length === 0) return null
  return (
    variants.value.find((v) => v.colorSlug === selectedVariantSlug.value) ??
    getDefaultVariant(props.product)
  )
})

const categoryLabel = computed(() =>
  props.product ? resolveCategoryLabel(props.product, catalog.categories) : null,
)

const gallerySlides = computed<GallerySlide[]>(() => {
  if (!props.product) return []

  if (variants.value.length > 0) {
    const slides: GallerySlide[] = variants.value.map((variant) => ({
      url: variant.imageUrl?.trim() || props.product!.image,
      variant,
    }))
    const seenUrls = new Set(slides.map((s) => s.url))
    const rawExtra = Array.isArray(props.product.images) ? props.product.images : []
    for (const rawUrl of rawExtra) {
      const clean = rawUrl?.trim()
      if (clean && !seenUrls.has(clean)) {
        seenUrls.add(clean)
        slides.push({ url: clean, variant: null })
      }
    }
    return slides
  }

  return getProductImages(props.product).map((url) => ({ url, variant: null }))
})

const activeSlide = computed<GallerySlide | null>(
  () => gallerySlides.value[activeImageIdx.value] ?? null,
)
const activeImageUrl = computed(
  () => activeSlide.value?.url ?? props.product?.image ?? '',
)
const effectivePrice = computed(() => (props.product ? getEffectivePrice(props.product) : 0))
const discountPercent = computed(() => (props.product ? getDiscountPercent(props.product) : null))
const activeStock = computed(() =>
  props.product ? getAvailableStock(props.product, selectedVariant.value) : 0,
)
const isOutOfStock = computed(() => activeStock.value <= 0)

function syncQuantityToVariant(variant: ProductVariant) {
  if (variant.stockQuantity > 0) {
    quantity.value = Math.min(variant.stockQuantity, Math.max(1, quantity.value))
  } else {
    quantity.value = 1
  }
}

function selectVariant(variant: ProductVariant) {
  selectedVariantSlug.value = variant.colorSlug
  const slideIdx = gallerySlides.value.findIndex(
    (slide) => slide.variant?.colorSlug === variant.colorSlug,
  )
  if (slideIdx !== -1) {
    activeImageIdx.value = slideIdx
  }
  syncQuantityToVariant(variant)
}

function selectImage(idx: number) {
  if (gallerySlides.value.length === 0) return
  const nextIdx = (idx + gallerySlides.value.length) % gallerySlides.value.length
  activeImageIdx.value = nextIdx

  const slide = gallerySlides.value[nextIdx]
  if (slide?.variant) {
    selectedVariantSlug.value = slide.variant.colorSlug
    syncQuantityToVariant(slide.variant)
  }
}

const directCardWhatsAppUrl = computed(() => {
  if (!props.product) return '#'
  return buildCardOnlyWhatsAppUrl([
    {
      product: props.product,
      quantity: quantity.value,
      ...(selectedVariant.value ? { variant: selectedVariant.value } : {}),
    },
  ])
})

function addAndClose() {
  if (!props.product || isOutOfStock.value || props.readonly) return
  cart.addItem(props.product, quantity.value, selectedVariant.value)
  emit('close')
}

function handleKeydown(event: KeyboardEvent) {
  if (!props.product) return
  if (event.key === 'Escape') {
    event.stopImmediatePropagation()
    emit('close')
  } else if (gallerySlides.value.length > 1) {
    if (event.key === 'ArrowRight') selectImage(activeImageIdx.value + 1)
    if (event.key === 'ArrowLeft') selectImage(activeImageIdx.value - 1)
  }
}

watch(
  () => props.product,
  async (current) => {
    if (typeof document !== 'undefined') {
      if (current) {
        document.body.style.overflow = 'hidden'
      } else if (!props.readonly && !cart.isOpen) {
        document.body.style.overflow = ''
      }
    }

    if (current) {
      const requested = props.initialVariantSlug
        ? current.variants?.find((v) => v.colorSlug === props.initialVariantSlug)
        : null
      const initialVariant = requested ?? getDefaultVariant(current)
      selectedVariantSlug.value = initialVariant?.colorSlug ?? null

      const maxStock = Math.max(1, getAvailableStock(current, initialVariant) || 1)
      quantity.value = Math.min(maxStock, Math.max(1, props.initialQuantity || 1))

      const matchingSlideIdx = initialVariant
        ? gallerySlides.value.findIndex(
            (slide) => slide.variant?.colorSlug === initialVariant.colorSlug,
          )
        : 0
      activeImageIdx.value = matchingSlideIdx >= 0 ? matchingSlideIdx : 0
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
  window.addEventListener('keydown', handleKeydown, true)
}

onUnmounted(() => {
  modalCtx?.revert()
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleKeydown, true)
  }
  if (typeof document !== 'undefined' && !props.readonly && !cart.isOpen) {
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

              <template v-if="gallerySlides.length > 1">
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
                  {{ activeImageIdx + 1 }} / {{ gallerySlides.length }}
                </span>
              </template>
            </div>

            <div
              v-if="gallerySlides.length > 1"
              class="modal-thumbs"
              role="group"
              aria-label="Galería de fotos del producto"
            >
              <button
                v-for="(slide, idx) in gallerySlides"
                :key="`${slide.url}-${slide.variant?.colorSlug ?? idx}`"
                type="button"
                class="modal-thumb"
                :class="{ 'is-active': idx === activeImageIdx }"
                :aria-label="
                  slide.variant
                    ? `Ver color ${slide.variant.colorName}`
                    : `Ver foto ${idx + 1} de ${product.title}`
                "
                @click="selectImage(idx)"
              >
                <img :src="slide.url" :alt="`${product.title} miniatura ${idx + 1}`" />
                <span
                  v-if="slide.variant"
                  class="modal-thumb__dot"
                  :style="{ backgroundColor: slide.variant.colorHex }"
                  aria-hidden="true"
                ></span>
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

            <!-- Selector de colores en el modal -->
            <div v-if="variants.length > 0" class="modal-variants">
              <div class="modal-variants__head">
                <span class="modal-variants__label">Color</span>
                <strong
                  v-if="selectedVariant"
                  class="modal-variants__selected"
                  :class="{ 'is-soldout': isOutOfStock }"
                >
                  {{ selectedVariant.colorName }}
                  <template v-if="isOutOfStock"> · Agotado</template>
                </strong>
              </div>

              <div class="modal-variants__list" role="radiogroup" aria-label="Elegir color">
                <button
                  v-for="variant in variants"
                  :key="variant.id"
                  type="button"
                  role="radio"
                  class="variant-pill"
                  :class="{
                    'is-active': selectedVariant?.colorSlug === variant.colorSlug,
                    'is-soldout': variant.stockQuantity <= 0,
                  }"
                  :aria-checked="selectedVariant?.colorSlug === variant.colorSlug"
                  @click="selectVariant(variant)"
                >
                  <span
                    class="variant-pill__dot"
                    :style="{ backgroundColor: variant.colorHex }"
                    aria-hidden="true"
                  ></span>
                  <span class="variant-pill__name">{{ variant.colorName }}</span>
                  <span class="variant-pill__stock tabular-nums">
                    {{ variant.stockQuantity > 0 ? variant.stockQuantity : 'Agotado' }}
                  </span>
                </button>
              </div>
            </div>

            <p class="modal-stock tabular-nums" :class="{ 'is-empty': isOutOfStock }">
              {{
                isOutOfStock
                  ? selectedVariant
                    ? `Color ${selectedVariant.colorName} actualmente agotado`
                    : 'Producto actualmente agotado'
                  : selectedVariant
                    ? `Disponible en ${selectedVariant.colorName}: ${activeStock} ${activeStock === 1 ? 'unidad' : 'unidades'}`
                    : `Stock disponible: ${activeStock} ${activeStock === 1 ? 'unidad' : 'unidades'}`
              }}
            </p>

            <p class="modal-description">{{ product.fullDescription }}</p>

            <template v-if="!readonly">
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
                    :disabled="quantity >= activeStock"
                    aria-label="Aumentar cantidad"
                    @click="quantity = Math.min(activeStock, quantity + 1)"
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
                  <template v-if="isOutOfStock">
                    {{
                      selectedVariant
                        ? `Agotado en ${selectedVariant.colorName}`
                        : 'Producto agotado'
                    }}
                  </template>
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
            </template>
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
  position: relative;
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

.modal-thumb__dot {
  position: absolute;
  bottom: 4px;
  right: 4px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 1.5px solid #ffffff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
  pointer-events: none;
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

.modal-variants {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.7rem 0.85rem;
  border-radius: 16px;
  background: var(--color-2);
  border: 1px solid var(--border-subtle);
}

.modal-variants__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.8rem;
}

.modal-variants__label {
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
}

.modal-variants__selected {
  color: var(--color-5);
  font-weight: 700;
}

.modal-variants__selected.is-soldout {
  color: #a62639;
}

.modal-variants__list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.variant-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  height: 34px;
  padding: 0 0.72rem;
  border-radius: var(--radius-pill);
  border: 1.5px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--ink-primary);
  font-size: 0.8rem;
  font-weight: 600;
  transition:
    border-color 0.18s ease,
    background-color 0.18s ease,
    transform 0.15s ease;
}

.variant-pill:hover {
  border-color: var(--color-4);
}

.variant-pill.is-active {
  border-color: var(--color-5);
  background: rgba(84, 40, 131, 0.08);
  color: var(--color-5);
}

.variant-pill.is-soldout {
  opacity: 0.62;
  border-style: dashed;
}

.variant-pill.is-soldout .variant-pill__name {
  text-decoration: line-through;
  color: #9e2a3b;
}

.variant-pill__dot {
  position: relative;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1.5px solid rgba(84, 40, 131, 0.28);
  flex-shrink: 0;
}

.variant-pill.is-soldout .variant-pill__dot::after {
  content: '';
  position: absolute;
  inset: -2px;
  margin: auto;
  width: 16px;
  height: 1.8px;
  background: #a62639;
  transform: rotate(-45deg);
}

.variant-pill__stock {
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--ink-muted);
}

.variant-pill.is-soldout .variant-pill__stock {
  color: #a62639;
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
