<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import BrandLogo from '@/components/BrandLogo.vue'
import QuoteItemModal from '@/components/QuoteItemModal.vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { storeConfig } from '@/config/store'
import { resolveCategoryLabel } from '@/data/products'
import { useCartStore } from '@/stores/cart'
import { useCatalogStore } from '@/stores/catalog'
import {
  getCartItemKey,
  getDiscountPercent,
  getEffectivePrice,
  getProductDisplayImage,
  type CartItem,
} from '@/types/catalog'
import { formatPrice } from '@/utils/whatsapp'

interface Props {
  items: CartItem[]
  customerName?: string
  isLoading?: boolean
  missingCount?: number
}

const props = withDefaults(defineProps<Props>(), {
  customerName: '',
  isLoading: false,
  missingCount: 0,
})

const emit = defineEmits<{
  close: []
}>()

const cart = useCartStore()
const catalog = useCatalogStore()
const panelRef = ref<HTMLElement | null>(null)
const inspectedItem = ref<CartItem | null>(null)
let modalCtx: gsap.Context | undefined

const isOpen = computed(() => props.isLoading || props.items.length > 0)
const totalItems = computed(() => props.items.reduce((sum, item) => sum + item.quantity, 0))
const totalAmount = computed(() =>
  props.items.reduce((sum, item) => sum + getEffectivePrice(item.product) * item.quantity, 0),
)
const totalSavings = computed(() =>
  props.items.reduce((sum, item) => {
    const effective = getEffectivePrice(item.product)
    const diff = item.product.price - effective
    return diff > 0 ? sum + diff * item.quantity : sum
  }, 0),
)

function handleKeydown(event: KeyboardEvent) {
  if (!isOpen.value || inspectedItem.value) return
  if (event.key === 'Escape') {
    emit('close')
  }
}

watch(isOpen, async (open) => {
  if (!open) {
    inspectedItem.value = null
  }
  if (typeof document !== 'undefined') {
    document.body.style.overflow = open ? 'hidden' : ''
  }
  if (open) {
    await nextTick()
    if (panelRef.value && !prefersReducedMotion()) {
      modalCtx?.revert()
      modalCtx = gsap.context(() => {
        gsap.fromTo(
          panelRef.value,
          { opacity: 0, scale: 0.96, y: 20 },
          {
            opacity: 1,
            scale: 1,
            y: 0,
            duration: 0.32,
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
      class="order-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shared-order-title"
      @click.self="emit('close')"
    >
      <div ref="panelRef" class="order-ticket">
        <div class="order-grabber" aria-hidden="true"></div>

        <!-- Encabezado boutique -->
        <header class="ticket-header">
          <div class="ticket-header__top">
            <div class="ticket-brand">
              <BrandLogo size="sm" />
              <span class="ticket-brand__name">{{ storeConfig.brandName }}</span>
            </div>

            <button
              type="button"
              class="ticket-close"
              aria-label="Cerrar detalle del pedido"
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

          <div class="ticket-heading">
            <h2 id="shared-order-title" class="ticket-title">
              {{ isLoading ? 'Cargando pedido...' : 'Detalle del pedido' }}
            </h2>

            <div v-if="!isLoading" class="ticket-meta">
              <span class="tabular-nums">
                {{ items.length }} {{ items.length === 1 ? 'producto' : 'productos' }} ·
                {{ totalItems }} {{ totalItems === 1 ? 'unidad' : 'unidades' }}
              </span>
              <span v-if="customerName" class="ticket-customer">
                Cliente: {{ customerName }}
              </span>
            </div>
          </div>
        </header>

        <!-- Estado de carga -->
        <div v-if="isLoading" class="ticket-loading">
          <div class="ticket-spinner" aria-hidden="true"></div>
          <p class="ticket-loading__text">Preparando el detalle del pedido...</p>
        </div>

        <!-- Cuerpo del recibo -->
        <template v-else>
          <div class="ticket-body">
            <p v-if="missingCount > 0" class="ticket-notice" role="status">
              {{
                missingCount === 1
                  ? '1 artículo de este enlace ya no está disponible.'
                  : `${missingCount} artículos de este enlace ya no están disponibles.`
              }}
            </p>

            <ul class="ticket-list">
              <li
                v-for="item in items"
                :key="getCartItemKey(item.product.id, item.variant)"
                class="ticket-item"
              >
                <button
                  type="button"
                  class="ticket-item__media"
                  :title="`Ver ficha de ${item.product.title}`"
                  @click="inspectedItem = item"
                >
                  <img
                    :src="getProductDisplayImage(item.product, item.variant)"
                    :alt="
                      item.variant
                        ? `${item.product.title} (${item.variant.colorName})`
                        : item.product.title
                    "
                    class="ticket-item__img"
                  />
                  <span class="ticket-item__qty tabular-nums">×{{ item.quantity }}</span>
                </button>

                <div class="ticket-item__content">
                  <div class="ticket-item__kicker">
                    <span class="ticket-item__cat">
                      {{ resolveCategoryLabel(item.product, catalog.categories) }}
                      <template v-if="item.product.subcategoryName">
                        · {{ item.product.subcategoryName }}
                      </template>
                    </span>
                    <span v-if="item.product.isOnSale" class="ticket-item__offer">
                      {{
                        getDiscountPercent(item.product)
                          ? `-${getDiscountPercent(item.product)}%`
                          : 'Oferta'
                      }}
                    </span>
                  </div>

                  <button
                    type="button"
                    class="ticket-item__title"
                    @click="inspectedItem = item"
                  >
                    {{ item.product.title }}
                  </button>

                  <span v-if="item.variant" class="ticket-item__color">
                    <span
                      class="ticket-item__color-dot"
                      :style="{ backgroundColor: item.variant.colorHex }"
                      aria-hidden="true"
                    ></span>
                    <span>{{ item.variant.colorName }}</span>
                  </span>

                  <div class="ticket-item__bottom">
                    <div class="ticket-item__calc tabular-nums">
                      <span class="ticket-item__unit">
                        {{ item.quantity }} × {{ formatPrice(getEffectivePrice(item.product)) }}
                      </span>
                      <span v-if="item.product.isOnSale" class="ticket-item__old">
                        {{ formatPrice(item.product.price) }}
                      </span>
                    </div>

                    <strong class="ticket-item__subtotal tabular-nums">
                      {{ formatPrice(getEffectivePrice(item.product) * item.quantity) }}
                    </strong>
                  </div>
                </div>
              </li>
            </ul>
          </div>

          <!-- Corte decorativo tipo ticket -->
          <div class="ticket-divider" aria-hidden="true">
            <span class="ticket-divider__notch ticket-divider__notch--left"></span>
            <span class="ticket-divider__line"></span>
            <span class="ticket-divider__notch ticket-divider__notch--right"></span>
          </div>

          <!-- Resumen final limpio -->
          <footer class="ticket-footer">
            <div class="ticket-summary-row">
              <span>Cantidad total</span>
              <span class="ticket-summary-val tabular-nums">
                {{ totalItems }} {{ totalItems === 1 ? 'unidad' : 'unidades' }}
              </span>
            </div>

            <div v-if="totalSavings > 0" class="ticket-summary-row ticket-summary-row--savings">
              <span>Ahorro en ofertas</span>
              <span class="ticket-summary-val tabular-nums">-{{ formatPrice(totalSavings) }}</span>
            </div>

            <div class="ticket-total-row">
              <span class="ticket-total-label">Total a pagar</span>
              <strong class="ticket-total-value tabular-nums">
                {{ formatPrice(totalAmount) }}
              </strong>
            </div>
          </footer>
        </template>
      </div>
    </div>
  </Teleport>

  <QuoteItemModal :item="inspectedItem" @close="inspectedItem = null" />
</template>

<style scoped>
.order-overlay {
  position: fixed;
  inset: 0;
  z-index: 65;
  padding: 1.25rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(58, 36, 86, 0.44);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.order-ticket {
  position: relative;
  width: 100%;
  max-width: 460px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  border-radius: 30px;
  background: var(--bg-surface);
  border: 1px solid rgba(255, 255, 255, 0.85);
  box-shadow:
    0 32px 70px -22px rgba(84, 40, 131, 0.32),
    0 8px 24px -10px rgba(84, 40, 131, 0.14);
  overflow: hidden;
}

.order-grabber {
  display: none;
  width: 40px;
  height: 4px;
  border-radius: var(--radius-pill);
  background: rgba(84, 40, 131, 0.22);
  margin: 0.65rem auto 0;
}

/* Encabezado */
.ticket-header {
  padding: 1.25rem 1.45rem 1.15rem;
  background: linear-gradient(
    145deg,
    var(--color-2) 0%,
    rgba(255, 214, 224, 0.38) 58%,
    rgba(195, 177, 225, 0.24) 100%
  );
  border-bottom: 1px solid rgba(84, 40, 131, 0.08);
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.ticket-header__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.ticket-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
}

.ticket-brand__name {
  font-size: 0.8rem;
  font-weight: 800;
  letter-spacing: 0.18em;
  color: var(--color-5);
}

.ticket-close {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(84, 40, 131, 0.1);
  color: var(--color-5);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    background-color 0.2s ease,
    transform 0.15s ease;
}

.ticket-close:hover {
  background: var(--color-3);
  transform: scale(1.05);
}

.ticket-heading {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.ticket-title {
  font-size: 1.38rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--ink-primary);
  line-height: 1.18;
}

.ticket-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem 0.65rem;
  font-size: 0.84rem;
  font-weight: 500;
  color: var(--ink-secondary);
}

.ticket-customer {
  display: inline-flex;
  align-items: center;
  padding: 0.16rem 0.62rem;
  border-radius: var(--radius-pill);
  background: rgba(84, 40, 131, 0.1);
  color: var(--color-5);
  font-size: 0.78rem;
  font-weight: 700;
}

/* Carga */
.ticket-loading {
  padding: 3.2rem 1.5rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
}

.ticket-spinner {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 2.5px solid var(--color-3);
  border-top-color: var(--color-5);
  animation: spin 0.75s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.ticket-loading__text {
  font-size: 0.88rem;
  color: var(--ink-secondary);
  font-weight: 500;
}

/* Lista de productos */
.ticket-body {
  flex: 1;
  overflow-y: auto;
  padding: 0.45rem 1.45rem 0.55rem;
}

.ticket-notice {
  margin: 0.65rem 0 0.25rem;
  padding: 0.55rem 0.85rem;
  border-radius: 12px;
  background: var(--color-2);
  color: var(--color-5);
  font-size: 0.78rem;
  font-weight: 600;
}

.ticket-list {
  list-style: none;
  display: flex;
  flex-direction: column;
}

.ticket-item {
  display: flex;
  align-items: center;
  gap: 0.95rem;
  padding: 0.95rem 0;
  border-bottom: 1px solid rgba(84, 40, 131, 0.08);
}

.ticket-item:last-child {
  border-bottom: none;
}

.ticket-item__media {
  position: relative;
  width: 74px;
  height: 74px;
  border-radius: 18px;
  overflow: hidden;
  flex-shrink: 0;
  background: var(--bg-image);
  border: 1px solid rgba(84, 40, 131, 0.08);
  padding: 0;
  box-shadow: 0 6px 16px -8px rgba(84, 40, 131, 0.22);
}

.ticket-item__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s ease;
}

.ticket-item__media:hover .ticket-item__img {
  transform: scale(1.06);
}

.ticket-item__qty {
  position: absolute;
  bottom: 0.32rem;
  right: 0.32rem;
  min-width: 24px;
  height: 20px;
  padding: 0 0.38rem;
  border-radius: var(--radius-pill);
  background: rgba(84, 40, 131, 0.92);
  backdrop-filter: blur(4px);
  color: var(--color-1);
  font-size: 0.7rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.ticket-item__content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.ticket-item__kicker {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.ticket-item__cat {
  font-size: 0.66rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ticket-item__offer {
  flex-shrink: 0;
  padding: 0.08rem 0.42rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
  font-size: 0.64rem;
  font-weight: 800;
}

.ticket-item__title {
  text-align: left;
  font-size: 0.98rem;
  font-weight: 650;
  color: var(--ink-primary);
  line-height: 1.25;
  transition: color 0.2s ease;
}

.ticket-item__title:hover {
  color: var(--color-5);
}

.ticket-item__color {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.12rem 0.52rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  border: 1px solid rgba(84, 40, 131, 0.12);
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--color-5);
}

.ticket-item__color-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1px solid rgba(84, 40, 131, 0.25);
  flex-shrink: 0;
}

.ticket-item__bottom {
  margin-top: 0.22rem;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.65rem;
}

.ticket-item__calc {
  display: inline-flex;
  align-items: baseline;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.ticket-item__unit {
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--ink-secondary);
}

.ticket-item__old {
  font-size: 0.74rem;
  color: var(--ink-muted);
  text-decoration: line-through;
}

.ticket-item__subtotal {
  font-size: 1.02rem;
  font-weight: 700;
  color: var(--ink-primary);
  white-space: nowrap;
}

/* Corte decorativo tipo ticket */
.ticket-divider {
  position: relative;
  height: 20px;
  display: flex;
  align-items: center;
  background: linear-gradient(to bottom, var(--bg-surface) 50%, #fdf9f4 50%);
}

.ticket-divider__line {
  width: 100%;
  margin-inline: 1.45rem;
  border-top: 1.5px dashed rgba(84, 40, 131, 0.18);
}

.ticket-divider__notch {
  position: absolute;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: rgba(58, 36, 86, 0.36);
}

.ticket-divider__notch--left {
  left: -10px;
}

.ticket-divider__notch--right {
  right: -10px;
}

/* Footer resumen */
.ticket-footer {
  padding: 0.75rem 1.45rem calc(1.35rem + env(safe-area-inset-bottom));
  background: #fdf9f4;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.ticket-summary-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.85rem;
  color: var(--ink-secondary);
}

.ticket-summary-val {
  font-weight: 600;
  color: var(--ink-primary);
}

.ticket-summary-row--savings .ticket-summary-val {
  color: #15803d;
}

.ticket-total-row {
  margin-top: 0.35rem;
  padding-top: 0.65rem;
  border-top: 1px solid rgba(84, 40, 131, 0.1);
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
}

.ticket-total-label {
  font-size: 0.96rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.ticket-total-value {
  font-size: 1.55rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--color-5);
}

@media (max-width: 560px) {
  .order-overlay {
    padding: 0;
    align-items: flex-end;
  }

  .order-ticket {
    max-width: 100%;
    max-height: 92vh;
    border-radius: 28px 28px 0 0;
  }

  .order-grabber {
    display: block;
  }

  .ticket-header {
    padding: 0.95rem 1.25rem 1rem;
  }

  .ticket-body {
    padding: 0.35rem 1.25rem 0.5rem;
  }

  .ticket-footer {
    padding: 0.7rem 1.25rem calc(1.25rem + env(safe-area-inset-bottom));
  }

  .ticket-item__media {
    width: 68px;
    height: 68px;
  }
}
</style>
