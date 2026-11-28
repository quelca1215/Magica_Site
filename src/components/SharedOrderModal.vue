<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { storeConfig } from '@/config/store'
import { CATEGORY_MAP } from '@/data/products'
import { useCartStore } from '@/stores/cart'
import type { CartItem } from '@/types/catalog'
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
const panelRef = ref<HTMLElement | null>(null)
const isExporting = ref(false)
let modalCtx: gsap.Context | undefined

const isOpen = computed(() => props.items.length > 0)
const totalItems = computed(() => props.items.reduce((sum, item) => sum + item.quantity, 0))
const totalAmount = computed(() =>
  props.items.reduce((sum, item) => sum + item.product.price * item.quantity, 0),
)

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
  if (event.key === 'Escape' && isOpen.value) {
    emit('close')
  }
}

watch(isOpen, async (open) => {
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
        <div class="shared-header">
          <div>
            <span class="shared-eyebrow">{{ storeConfig.brandName }} · Pedido compartido</span>
            <h2 id="shared-order-title" class="shared-title">
              Resumen visual ({{ totalItems }} {{ totalItems === 1 ? 'artículo' : 'artículos' }})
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

        <ul class="shared-list">
          <li v-for="item in items" :key="item.product.id" class="shared-item">
            <img :src="item.product.image" :alt="item.product.title" class="shared-item__img" />
            <div class="shared-item__body">
              <span class="shared-item__cat">{{ CATEGORY_MAP[item.product.type].label }}</span>
              <h3 class="shared-item__title">{{ item.product.title }}</h3>
              <p class="shared-item__desc">{{ item.product.shortDescription }}</p>
              <div class="shared-item__meta">
                <span class="shared-item__qty tabular-nums">{{ item.quantity }}x</span>
                <span class="shared-item__unit tabular-nums">
                  {{ formatPrice(item.product.price) }} c/u
                </span>
                <strong class="shared-item__subtotal tabular-nums">
                  {{ formatPrice(item.product.price * item.quantity) }}
                </strong>
              </div>
            </div>
          </li>
        </ul>

        <div class="shared-footer">
          <div class="shared-total-row">
            <span>Total estimado</span>
            <strong class="shared-total-value tabular-nums">{{ formatPrice(totalAmount) }}</strong>
          </div>

          <div class="shared-actions">
            <button type="button" class="shared-btn-primary" @click="loadIntoCart">
              Cargar pedido en mi carrito
            </button>

            <button
              type="button"
              class="shared-btn-secondary"
              :disabled="isExporting"
              @click="handleDownloadCard"
            >
              {{ isExporting ? 'Generando...' : 'Descargar tarjeta PNG' }}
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
  background: rgba(74, 78, 105, 0.48);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.shared-panel {
  width: 100%;
  max-width: 580px;
  max-height: 90vh;
  display: flex;
  flex-direction: column;
  border-radius: 24px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-modal);
  overflow: hidden;
}

.shared-header {
  padding: 1.25rem 1.4rem;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  background: var(--color-2);
}

.shared-eyebrow {
  display: inline-block;
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--color-5);
  background: var(--color-3);
  padding: 0.18rem 0.6rem;
  border-radius: var(--radius-pill);
  margin-bottom: 0.35rem;
}

.shared-title {
  font-size: 1.2rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.shared-customer {
  margin-top: 0.2rem;
  font-size: 0.85rem;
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

.shared-list {
  flex: 1;
  overflow-y: auto;
  list-style: none;
  padding: 1.1rem 1.4rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.shared-item {
  display: flex;
  gap: 0.9rem;
  padding: 0.75rem;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
}

.shared-item__img {
  width: 76px;
  height: 76px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  flex-shrink: 0;
  background: var(--bg-image);
}

.shared-item__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.shared-item__cat {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-muted);
}

.shared-item__title {
  font-size: 0.98rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.shared-item__desc {
  font-size: 0.8rem;
  color: var(--ink-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.shared-item__meta {
  margin-top: auto;
  padding-top: 0.3rem;
  display: flex;
  align-items: baseline;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.shared-item__qty {
  font-size: 0.78rem;
  font-weight: 700;
  padding: 0.12rem 0.5rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
}

.shared-item__unit {
  font-size: 0.78rem;
  color: var(--ink-muted);
}

.shared-item__subtotal {
  margin-left: auto;
  font-size: 0.98rem;
  color: var(--ink-primary);
}

.shared-footer {
  padding: 1.1rem 1.4rem calc(1.25rem + env(safe-area-inset-bottom));
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.shared-total-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 0.95rem;
  color: var(--ink-secondary);
}

.shared-total-value {
  font-size: 1.4rem;
  color: var(--ink-primary);
}

.shared-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.6rem;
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
    max-height: 90vh;
    border-radius: 24px 24px 0 0;
  }

  .shared-actions {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
