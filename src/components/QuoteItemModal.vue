<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { resolveCategoryLabel } from '@/data/products'
import { useCatalogStore } from '@/stores/catalog'
import {
  getDiscountPercent,
  getEffectivePrice,
  getProductDisplayImage,
  type CartItem,
} from '@/types/catalog'
import { formatPrice } from '@/utils/whatsapp'

interface Props {
  item: CartItem | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  close: []
}>()

const catalog = useCatalogStore()
const cardRef = ref<HTMLElement | null>(null)
let modalCtx: gsap.Context | undefined

const displayImage = computed(() =>
  props.item ? getProductDisplayImage(props.item.product, props.item.variant) : '',
)
const categoryLabel = computed(() =>
  props.item ? resolveCategoryLabel(props.item.product, catalog.categories) : '',
)
const unitPrice = computed(() => (props.item ? getEffectivePrice(props.item.product) : 0))
const itemTotal = computed(() => (props.item ? unitPrice.value * props.item.quantity : 0))
const discountPercent = computed(() =>
  props.item ? getDiscountPercent(props.item.product) : null,
)

function handleKeydown(event: KeyboardEvent) {
  if (!props.item) return
  if (event.key === 'Escape') {
    event.stopImmediatePropagation()
    emit('close')
  }
}

watch(
  () => props.item,
  async (current) => {
    if (!current) return
    await nextTick()
    if (cardRef.value && !prefersReducedMotion()) {
      modalCtx?.revert()
      modalCtx = gsap.context(() => {
        gsap.fromTo(
          cardRef.value,
          { opacity: 0, scale: 0.95, y: 14 },
          {
            opacity: 1,
            scale: 1,
            y: 0,
            duration: 0.26,
            ease: 'power3.out',
            clearProps: 'transform,opacity',
          },
        )
      })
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
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="item"
      class="quote-item-overlay"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="`quote-item-title-${item.product.id}`"
      @click.self="emit('close')"
    >
      <article ref="cardRef" class="quote-item-card">
        <div class="quote-item-media">
          <img
            :src="displayImage"
            :alt="
              item.variant
                ? `${item.product.title} (${item.variant.colorName})`
                : item.product.title
            "
            class="quote-item-img"
          />

          <span class="quote-item-qty tabular-nums">
            Cantidad ×{{ item.quantity }}
          </span>

          <button
            type="button"
            class="quote-item-close"
            aria-label="Volver al detalle del pedido"
            @click="emit('close')"
          >
            <svg
              width="17"
              height="17"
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

        <div class="quote-item-body">
          <div class="quote-item-tags">
            <span class="quote-tag">
              {{ categoryLabel }}
              <template v-if="item.product.subcategoryName">
                · {{ item.product.subcategoryName }}
              </template>
            </span>
            <span v-if="item.product.isOnSale" class="quote-tag quote-tag--offer">
              {{ discountPercent ? `-${discountPercent}%` : item.product.offerLabel || 'Oferta' }}
            </span>
          </div>

          <h3 :id="`quote-item-title-${item.product.id}`" class="quote-item-title">
            {{ item.product.title }}
          </h3>

          <div v-if="item.variant" class="quote-item-color">
            <span
              class="quote-item-color__dot"
              :style="{ backgroundColor: item.variant.colorHex }"
              aria-hidden="true"
            ></span>
            <span class="quote-item-color__label">Color:</span>
            <strong class="quote-item-color__name">{{ item.variant.colorName }}</strong>
          </div>

          <p v-if="item.product.fullDescription || item.product.shortDescription" class="quote-item-desc">
            {{ item.product.fullDescription || item.product.shortDescription }}
          </p>

          <div class="quote-item-pricing">
            <div class="quote-item-unit tabular-nums">
              <span class="quote-item-unit__label">Precio unitario</span>
              <div class="quote-item-unit__vals">
                <strong>{{ formatPrice(unitPrice) }}</strong>
                <span v-if="item.product.isOnSale" class="quote-item-unit__old">
                  {{ formatPrice(item.product.price) }}
                </span>
              </div>
            </div>

            <div class="quote-item-total tabular-nums">
              <span class="quote-item-total__label">
                Total ({{ item.quantity }} {{ item.quantity === 1 ? 'u.' : 'u.' }})
              </span>
              <strong class="quote-item-total__val">{{ formatPrice(itemTotal) }}</strong>
            </div>
          </div>
        </div>
      </article>
    </div>
  </Teleport>
</template>

<style scoped>
.quote-item-overlay {
  position: fixed;
  inset: 0;
  z-index: 75;
  padding: 1.25rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(45, 26, 70, 0.56);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.quote-item-card {
  width: 100%;
  max-width: 410px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  border-radius: 28px;
  background: var(--bg-surface);
  border: 1px solid rgba(255, 255, 255, 0.85);
  box-shadow:
    0 32px 70px -18px rgba(45, 26, 70, 0.42),
    0 8px 24px -8px rgba(84, 40, 131, 0.2);
  overflow: hidden;
}

.quote-item-media {
  position: relative;
  aspect-ratio: 4 / 3.6;
  background: var(--bg-image);
  overflow: hidden;
  flex-shrink: 0;
}

.quote-item-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.quote-item-qty {
  position: absolute;
  top: 0.85rem;
  left: 0.85rem;
  padding: 0.3rem 0.78rem;
  border-radius: var(--radius-pill);
  background: rgba(84, 40, 131, 0.92);
  backdrop-filter: blur(6px);
  color: var(--color-1);
  font-size: 0.78rem;
  font-weight: 700;
  box-shadow: 0 6px 16px rgba(45, 26, 70, 0.25);
}

.quote-item-close {
  position: absolute;
  top: 0.85rem;
  right: 0.85rem;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(6px);
  border: 1px solid rgba(84, 40, 131, 0.12);
  color: var(--color-5);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    background-color 0.2s ease,
    transform 0.15s ease;
}

.quote-item-close:hover {
  background: var(--color-3);
  transform: scale(1.05);
}

.quote-item-body {
  padding: 1.2rem 1.35rem 1.35rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.quote-item-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.quote-tag {
  display: inline-flex;
  align-items: center;
  padding: 0.18rem 0.62rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  color: var(--color-5);
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.quote-tag--offer {
  background: var(--color-3);
}

.quote-item-title {
  font-size: 1.24rem;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: var(--ink-primary);
  line-height: 1.22;
}

.quote-item-color {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.3rem 0.78rem;
  border-radius: var(--radius-pill);
  background: #fdf9f4;
  border: 1px solid rgba(84, 40, 131, 0.14);
  font-size: 0.82rem;
}

.quote-item-color__dot {
  width: 13px;
  height: 13px;
  border-radius: 50%;
  border: 1.5px solid rgba(84, 40, 131, 0.28);
  flex-shrink: 0;
}

.quote-item-color__label {
  color: var(--ink-muted);
  font-weight: 500;
}

.quote-item-color__name {
  color: var(--color-5);
  font-weight: 700;
}

.quote-item-desc {
  font-size: 0.86rem;
  line-height: 1.5;
  color: var(--ink-secondary);
}

.quote-item-pricing {
  margin-top: 0.35rem;
  padding: 0.85rem 1rem;
  border-radius: 18px;
  background: linear-gradient(135deg, var(--color-2) 0%, rgba(255, 214, 224, 0.34) 100%);
  border: 1px solid rgba(255, 214, 224, 0.9);
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem;
}

.quote-item-unit,
.quote-item-total {
  display: flex;
  flex-direction: column;
  gap: 0.16rem;
}

.quote-item-total {
  align-items: flex-end;
}

.quote-item-unit__label,
.quote-item-total__label {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ink-muted);
}

.quote-item-unit__vals {
  display: inline-flex;
  align-items: baseline;
  gap: 0.4rem;
  font-size: 0.94rem;
  color: var(--ink-primary);
}

.quote-item-unit__old {
  font-size: 0.78rem;
  color: var(--ink-muted);
  text-decoration: line-through;
}

.quote-item-total__val {
  font-size: 1.38rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--color-5);
  line-height: 1.1;
}

@media (max-width: 520px) {
  .quote-item-overlay {
    padding: 0.85rem;
  }

  .quote-item-card {
    max-width: 100%;
    border-radius: 24px;
  }
}
</style>
