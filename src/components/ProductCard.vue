<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { resolveCategoryLabel } from '@/data/products'
import { useCartStore } from '@/stores/cart'
import { useCatalogStore } from '@/stores/catalog'
import {
  getAvailableStock,
  getCartItemKey,
  getDefaultVariant,
  getDiscountPercent,
  getEffectivePrice,
  getProductDisplayImage,
  getProductImages,
  type Product,
  type ProductVariant,
} from '@/types/catalog'
import { buildCardOnlyWhatsAppUrl, formatPrice } from '@/utils/whatsapp'

interface Props {
  product: Product
  priority?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  priority: false,
})

const emit = defineEmits<{
  openDetail: [product: Product, variantSlug?: string]
}>()

const cart = useCartStore()
const catalog = useCatalogStore()

const selectedVariantSlug = ref<string | null>(
  getDefaultVariant(props.product)?.colorSlug ?? null,
)

watch(
  () => props.product,
  (nextProduct) => {
    const stillExists = nextProduct.variants?.some(
      (v) => v.colorSlug === selectedVariantSlug.value,
    )
    if (!stillExists) {
      selectedVariantSlug.value = getDefaultVariant(nextProduct)?.colorSlug ?? null
    }
  },
)

const variants = computed<ProductVariant[]>(() => props.product.variants ?? [])
const selectedVariant = computed<ProductVariant | null>(() => {
  if (variants.value.length === 0) return null
  return (
    variants.value.find((v) => v.colorSlug === selectedVariantSlug.value) ??
    getDefaultVariant(props.product)
  )
})

const displayImage = computed(() => getProductDisplayImage(props.product, selectedVariant.value))
const activeStock = computed(() => getAvailableStock(props.product, selectedVariant.value))
const activeCartKey = computed(() => getCartItemKey(props.product.id, selectedVariant.value))

const categoryLabel = computed(() => resolveCategoryLabel(props.product, catalog.categories))
const galleryCount = computed(() => getProductImages(props.product).length)
const quantityInCart = computed(() =>
  cart.getQuantity(props.product.id, selectedVariant.value?.colorSlug),
)
const effectivePrice = computed(() => getEffectivePrice(props.product))
const discountPercent = computed(() => getDiscountPercent(props.product))
const isAllOutOfStock = computed(() => props.product.stockQuantity <= 0)
const isOutOfStock = computed(() => activeStock.value <= 0)
const isLowStock = computed(() => activeStock.value > 0 && activeStock.value <= 5)

const directCardWhatsAppUrl = computed(() =>
  buildCardOnlyWhatsAppUrl([
    {
      product: props.product,
      quantity: Math.max(1, quantityInCart.value),
      ...(selectedVariant.value ? { variant: selectedVariant.value } : {}),
    },
  ]),
)

const badgeToneClass = computed(() => {
  if (props.product.isOnSale) return 'badge--offer'
  if (props.product.badge === 'Nuevo') return 'badge--secondary'
  return 'badge--accent'
})

const topBadgeText = computed(() => {
  if (props.product.isOnSale) {
    return discountPercent.value ? `-${discountPercent.value}%` : props.product.offerLabel || 'Oferta'
  }
  return props.product.badge || null
})
</script>

<template>
  <article
    class="product-card"
    :class="{ 'is-out-of-stock': isAllOutOfStock }"
    data-testid="product-card"
  >
    <div class="product-card__media">
      <button
        type="button"
        class="product-card__image-trigger"
        :aria-label="`Ver detalle de ${product.title}`"
        @click="emit('openDetail', product, selectedVariant?.colorSlug)"
      >
        <img
          :src="displayImage"
          :alt="selectedVariant ? `${product.title} - ${selectedVariant.colorName}` : product.title"
          class="product-card__image"
          :loading="priority ? 'eager' : 'lazy'"
          decoding="async"
        />
      </button>

      <span v-if="isOutOfStock" class="product-card__badge badge--soldout">
        {{ selectedVariant ? `Agotado (${selectedVariant.colorName})` : 'Agotado' }}
      </span>
      <span v-else-if="topBadgeText" class="product-card__badge" :class="badgeToneClass">
        {{ topBadgeText }}
      </span>

      <span
        v-if="galleryCount > 1"
        class="product-card__gallery-pill tabular-nums"
        :aria-label="`${galleryCount} fotos disponibles`"
      >
        {{ galleryCount }} fotos
      </span>

      <button
        type="button"
        class="product-card__quickview"
        :aria-label="`Vista rápida de ${product.title}`"
        @click="emit('openDetail', product, selectedVariant?.colorSlug)"
      >
        <svg
          class="quickview-icon"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <span>Ver más</span>
      </button>
    </div>

    <div class="product-card__body">
      <div class="product-card__meta">
        <span class="type-chip">
          {{ categoryLabel }}
        </span>
        <span v-if="product.subcategoryName" class="sub-chip">
          {{ product.subcategoryName }}
        </span>
      </div>

      <h3 class="product-card__title">
        <button
          type="button"
          class="product-card__title-btn"
          @click="emit('openDetail', product, selectedVariant?.colorSlug)"
        >
          {{ product.title }}
        </button>
      </h3>

      <p class="product-card__description">{{ product.shortDescription }}</p>

      <!-- Selector interactivo de colores -->
      <div v-if="variants.length > 0" class="card-colors" role="group" aria-label="Colores disponibles">
        <div class="card-colors__swatches">
          <button
            v-for="variant in variants"
            :key="variant.id"
            type="button"
            class="color-swatch"
            :class="{
              'is-selected': selectedVariant?.colorSlug === variant.colorSlug,
              'is-soldout': variant.stockQuantity <= 0,
            }"
            :style="{ backgroundColor: variant.colorHex }"
            :title="
              variant.stockQuantity > 0
                ? `${variant.colorName} (${variant.stockQuantity} disp.)`
                : `${variant.colorName} — Agotado`
            "
            :aria-label="
              variant.stockQuantity > 0
                ? `Color ${variant.colorName}, ${variant.stockQuantity} disponibles`
                : `Color ${variant.colorName}, agotado`
            "
            :aria-pressed="selectedVariant?.colorSlug === variant.colorSlug"
            @click="selectedVariantSlug = variant.colorSlug"
          ></button>
        </div>
        <span v-if="selectedVariant" class="card-colors__label" :class="{ 'is-soldout': isOutOfStock }">
          {{ selectedVariant.colorName }}
        </span>
      </div>

      <div class="product-card__stock-row">
        <span
          class="stock-pill tabular-nums"
          :class="{
            'stock-pill--empty': isOutOfStock,
            'stock-pill--low': isLowStock,
          }"
        >
          {{
            isOutOfStock
              ? selectedVariant
                ? `Agotado en ${selectedVariant.colorName}`
                : 'Sin stock'
              : isLowStock
                ? selectedVariant
                  ? `¡Solo ${activeStock} en ${selectedVariant.colorName}!`
                  : `¡Solo ${activeStock} en stock!`
                : `${activeStock} disponibles`
          }}
        </span>
      </div>

      <div class="product-card__price-row">
        <div class="price-stack">
          <span v-if="product.isOnSale" class="product-card__old-price tabular-nums">
            {{ formatPrice(product.price) }}
          </span>
          <span
            class="product-card__price tabular-nums"
            :class="{ 'product-card__price--offer': product.isOnSale }"
          >
            {{ formatPrice(effectivePrice) }}
          </span>
        </div>

        <span v-if="quantityInCart > 0" class="product-card__in-cart">
          <span class="in-cart-dot" aria-hidden="true"></span>
          <span>{{ quantityInCart }}</span>
        </span>
      </div>

      <div class="product-card__actions">
        <button
          v-if="isOutOfStock"
          type="button"
          class="btn-add btn-add--disabled"
          disabled
        >
          Agotado
        </button>

        <button
          v-else-if="quantityInCart === 0"
          type="button"
          class="btn-add"
          @click="cart.addItem(product, 1, selectedVariant)"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
            <path d="M3 6h18" />
            <path d="M12 11v6" />
            <path d="M9 14h6" />
          </svg>
          <span class="btn-add__label">Agregar</span>
        </button>

        <div v-else class="qty-stepper" role="group" :aria-label="`Cantidad de ${product.title}`">
          <button
            type="button"
            class="qty-stepper__btn"
            :aria-label="`Quitar una unidad de ${product.title}`"
            @click="cart.decrementItem(activeCartKey)"
          >
            −
          </button>
          <span class="qty-stepper__value tabular-nums">{{ quantityInCart }}</span>
          <button
            type="button"
            class="qty-stepper__btn"
            :disabled="quantityInCart >= activeStock"
            :aria-label="`Sumar una unidad de ${product.title}`"
            @click="cart.incrementItem(activeCartKey)"
          >
            +
          </button>
        </div>

        <a
          v-if="!isOutOfStock"
          :href="directCardWhatsAppUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="btn-whatsapp"
          :title="`Pedir ${product.title} por WhatsApp`"
          :aria-label="`Pedir ${product.title} por WhatsApp`"
        >
          <svg
            width="15"
            height="15"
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
          <span class="btn-whatsapp__label">Pedir</span>
        </a>
      </div>
    </div>
  </article>
</template>

<style scoped>
.product-card {
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-lg);
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-card);
  overflow: hidden;
  transition:
    transform 0.28s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.28s ease,
    border-color 0.28s ease;
  position: relative;
}

.product-card.is-out-of-stock {
  opacity: 0.78;
}

.product-card:hover {
  transform: translateY(-4px);
  border-color: var(--color-4);
  box-shadow: var(--shadow-card-hover);
}

.product-card:active {
  transform: scale(0.99);
}

.product-card__media {
  position: relative;
  aspect-ratio: 1 / 1;
  background: var(--bg-image);
  overflow: hidden;
}

.product-card__image-trigger {
  width: 100%;
  height: 100%;
  display: block;
}

.product-card__image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1);
}

.product-card:hover .product-card__image {
  transform: scale(1.045);
}

.product-card__badge {
  position: absolute;
  top: 0.75rem;
  left: 0.75rem;
  padding: 0.24rem 0.65rem;
  border-radius: var(--radius-pill);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  pointer-events: none;
  box-shadow: 0 4px 10px rgba(74, 78, 105, 0.14);
}

.badge--accent {
  background: var(--color-3);
  color: var(--color-5);
}

.badge--secondary {
  background: var(--color-4);
  color: var(--color-5);
}

.badge--offer {
  background: #d9467a;
  color: #ffffff;
}

.badge--soldout {
  background: rgba(74, 78, 105, 0.88);
  color: #ffffff;
}

.product-card__gallery-pill {
  position: absolute;
  left: 0.65rem;
  bottom: 0.65rem;
  padding: 0.2rem 0.52rem;
  border-radius: var(--radius-pill);
  background: rgba(84, 40, 131, 0.78);
  backdrop-filter: blur(6px);
  color: #ffffff;
  font-size: 0.66rem;
  font-weight: 700;
  pointer-events: none;
}

.product-card__quickview {
  position: absolute;
  right: 0.65rem;
  bottom: 0.65rem;
  padding: 0.34rem 0.72rem;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  color: var(--ink-primary);
  font-size: 0.74rem;
  font-weight: 600;
  border: 1px solid var(--border-subtle);
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  opacity: 0;
  transform: translateY(6px);
  transition:
    opacity 0.2s ease,
    transform 0.2s ease,
    background-color 0.2s ease,
    color 0.2s ease;
  box-shadow: 0 4px 12px rgba(74, 78, 105, 0.1);
}

.product-card:hover .product-card__quickview,
.product-card:focus-within .product-card__quickview {
  opacity: 1;
  transform: translateY(0);
}

.product-card__quickview:hover {
  background: var(--color-3);
  color: var(--color-5);
}

.product-card__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 1rem 1.05rem 1.15rem;
  gap: 0.44rem;
}

.product-card__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.type-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.18rem 0.58rem;
  border-radius: var(--radius-pill);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  background: var(--color-2);
  color: var(--color-5);
}

.sub-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.16rem 0.5rem;
  border-radius: var(--radius-pill);
  font-size: 0.66rem;
  font-weight: 600;
  background: rgba(195, 177, 225, 0.28);
  color: var(--color-5);
}

.card-colors {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  margin-top: 0.15rem;
  flex-wrap: wrap;
}

.card-colors__swatches {
  display: flex;
  align-items: center;
  gap: 0.38rem;
  flex-wrap: wrap;
}

.color-swatch {
  position: relative;
  width: 21px;
  height: 21px;
  border-radius: 50%;
  border: 1.5px solid rgba(84, 40, 131, 0.25);
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease,
    opacity 0.15s ease;
}

.color-swatch:hover {
  transform: scale(1.12);
}

.color-swatch.is-selected {
  box-shadow:
    0 0 0 2px #ffffff,
    0 0 0 3.5px var(--color-5);
}

.color-swatch.is-soldout {
  opacity: 0.48;
}

.color-swatch.is-soldout::after {
  content: '';
  position: absolute;
  inset: -2px;
  margin: auto;
  width: 23px;
  height: 2px;
  background: #a62639;
  border-radius: 2px;
  transform: rotate(-45deg);
  pointer-events: none;
}

.card-colors__label {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ink-secondary);
}

.card-colors__label.is-soldout {
  color: #a62639;
  text-decoration: line-through;
}

.product-card__title {
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.28;
  color: var(--ink-primary);
}

.product-card__title-btn {
  text-align: left;
  transition: color 0.18s ease;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.product-card__title-btn:hover {
  text-decoration: underline;
  text-decoration-color: var(--color-4);
  text-underline-offset: 3px;
}

.product-card__description {
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--ink-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.product-card__stock-row {
  display: flex;
  align-items: center;
}

.stock-pill {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.stock-pill--low {
  color: #b45309;
  font-weight: 700;
}

.stock-pill--empty {
  color: #a62639;
  font-weight: 700;
}

.product-card__price-row {
  margin-top: auto;
  padding-top: 0.25rem;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
}

.price-stack {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.product-card__old-price {
  font-size: 0.84rem;
  color: var(--ink-muted);
  text-decoration: line-through;
}

.product-card__price {
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.product-card__price--offer {
  color: #c72c64;
}

.product-card__in-cart {
  font-size: 0.72rem;
  font-weight: 700;
  background: var(--color-3);
  color: var(--color-5);
  padding: 0.14rem 0.5rem;
  border-radius: var(--radius-pill);
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  white-space: nowrap;
}

.in-cart-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-5);
}

.product-card__actions {
  margin-top: 0.3rem;
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.btn-add {
  flex: 1;
  min-height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0 0.8rem;
  border-radius: var(--radius-pill);
  background: var(--color-5);
  color: var(--color-1);
  font-size: 0.84rem;
  font-weight: 600;
  transition:
    background-color 0.2s ease,
    color 0.2s ease,
    transform 0.15s ease;
}

.btn-add:hover:not(:disabled) {
  background: var(--color-4);
  color: var(--color-5);
}

.btn-add:active:not(:disabled) {
  transform: scale(0.96);
}

.btn-add--disabled {
  background: rgba(74, 78, 105, 0.2);
  color: var(--ink-secondary);
  cursor: not-allowed;
}

.qty-stepper {
  flex: 1;
  min-height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 0.25rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  border: 1px solid rgba(74, 78, 105, 0.14);
}

.qty-stepper__btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--color-5);
  transition:
    background-color 0.15s ease,
    transform 0.1s ease;
}

.qty-stepper__btn:hover:not(:disabled) {
  background: var(--color-1);
}

.qty-stepper__btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.qty-stepper__value {
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.btn-whatsapp {
  min-height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0 0.8rem;
  border-radius: var(--radius-pill);
  background: var(--color-1);
  color: var(--color-5);
  border: 1px solid var(--color-4);
  font-size: 0.82rem;
  font-weight: 700;
  transition:
    background-color 0.2s ease,
    color 0.2s ease,
    border-color 0.2s ease,
    transform 0.15s ease;
}

.btn-whatsapp:hover {
  background: var(--color-4);
  border-color: var(--color-4);
  color: var(--color-5);
}

.btn-whatsapp:active {
  transform: scale(0.95);
}

@media (max-width: 768px) {
  .product-card__quickview {
    opacity: 0.94;
    transform: translateY(0);
    padding: 0.24rem 0.55rem;
    font-size: 0.7rem;
    bottom: 0.5rem;
    right: 0.5rem;
  }
}

@media (max-width: 580px) {
  .product-card__body {
    padding: 0.75rem 0.75rem 0.85rem;
    gap: 0.35rem;
  }

  .product-card__title {
    font-size: 0.92rem;
    line-height: 1.25;
  }

  .product-card__description {
    display: none;
  }

  .product-card__price {
    font-size: 1.05rem;
  }

  .product-card__actions {
    gap: 0.35rem;
  }

  .btn-add {
    min-height: 36px;
    padding: 0 0.55rem;
    font-size: 0.78rem;
    gap: 0.25rem;
  }

  .qty-stepper {
    min-height: 36px;
  }

  .qty-stepper__btn {
    width: 28px;
    height: 28px;
  }

  .btn-whatsapp {
    min-height: 36px;
    padding: 0 0.55rem;
  }

  .btn-whatsapp__label {
    display: none;
  }
}
</style>
