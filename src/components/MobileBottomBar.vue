<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { useCartStore } from '@/stores/cart'
import { formatPrice } from '@/utils/whatsapp'

const cart = useCartStore()
const barRef = ref<HTMLElement | null>(null)
const isVisible = ref(false)
let ctx: gsap.Context | undefined

function checkScroll() {
  if (typeof window === 'undefined') return
  // Se muestra en móviles si el usuario hace scroll y tiene productos en el carrito
  const scrolled = window.scrollY > 140
  isVisible.value = scrolled && cart.totalItems > 0
}

watch(isVisible, async (visible) => {
  if (prefersReducedMotion()) return
  await nextTick()

  if (!barRef.value) return

  ctx?.revert()
  ctx = gsap.context(() => {
    if (visible) {
      gsap.fromTo(
        barRef.value,
        { y: 70, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.38, ease: 'back.out(1.2)', clearProps: 'transform' },
      )
    }
  }, barRef.value)
})

onMounted(() => {
  if (typeof window !== 'undefined') {
    window.addEventListener('scroll', checkScroll, { passive: true })
    checkScroll()
  }
})

watch(
  () => cart.totalItems,
  () => {
    checkScroll()
  },
)

onUnmounted(() => {
  ctx?.revert()
  if (typeof window !== 'undefined') {
    window.removeEventListener('scroll', checkScroll)
  }
})
</script>

<template>
  <aside
    v-if="isVisible"
    ref="barRef"
    class="mobile-bottom-bar"
    aria-label="Barra rápida de compra para móviles"
  >
    <div class="mobile-bottom-bar__inner">
      <button
        type="button"
        class="mobile-bottom-bar__summary"
        :aria-label="`Abrir carrito: ${cart.totalItems} productos por ${formatPrice(cart.subtotal)}`"
        @click="cart.openCart()"
      >
        <span class="mobile-bottom-bar__badge tabular-nums">
          {{ cart.totalItems }}
        </span>
        <div class="mobile-bottom-bar__info">
          <span class="mobile-bottom-bar__title">Mi Carrito</span>
          <span class="mobile-bottom-bar__total tabular-nums">{{ formatPrice(cart.subtotal) }}</span>
        </div>
      </button>

      <div class="mobile-bottom-bar__actions">
        <button
          type="button"
          class="mobile-bottom-bar__btn-checkout"
          @click="cart.openCart()"
        >
          <span>Ver pedido</span>
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12h14" />
            <path d="m12 5 7 7-7 7" />
          </svg>
        </button>

        <a
          :href="cart.whatsappOrderUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="mobile-bottom-bar__btn-wa"
          title="Enviar tarjetas por WhatsApp"
          aria-label="Enviar tarjetas por WhatsApp"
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
        </a>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.mobile-bottom-bar {
  position: fixed;
  bottom: max(0.85rem, env(safe-area-inset-bottom));
  left: 1rem;
  right: 1rem;
  z-index: 45;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

.mobile-bottom-bar__inner {
  pointer-events: auto;
  width: 100%;
  max-width: 480px;
  min-height: 54px;
  padding: 0.45rem 0.55rem 0.45rem 0.85rem;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
  border: 1px solid var(--color-3);
  box-shadow:
    0 16px 36px -10px rgba(74, 78, 105, 0.28),
    0 4px 12px -2px rgba(195, 177, 225, 0.35);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.mobile-bottom-bar__summary {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  text-align: left;
}

.mobile-bottom-bar__badge {
  min-width: 28px;
  height: 28px;
  padding: 0 0.35rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
  font-size: 0.82rem;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
}

.mobile-bottom-bar__info {
  display: flex;
  flex-direction: column;
}

.mobile-bottom-bar__title {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ink-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  line-height: 1.1;
}

.mobile-bottom-bar__total {
  font-size: 0.96rem;
  font-weight: 700;
  color: var(--ink-primary);
  line-height: 1.2;
}

.mobile-bottom-bar__actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.mobile-bottom-bar__btn-checkout {
  height: 40px;
  padding: 0 0.95rem;
  border-radius: var(--radius-pill);
  background: var(--color-5);
  color: var(--color-1);
  font-size: 0.84rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  transition:
    background-color 0.2s ease,
    transform 0.15s ease;
}

.mobile-bottom-bar__btn-checkout:active {
  transform: scale(0.96);
}

.mobile-bottom-bar__btn-wa {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--color-3);
  color: var(--color-5);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition:
    background-color 0.2s ease,
    transform 0.15s ease;
}

.mobile-bottom-bar__btn-wa:active {
  transform: scale(0.95);
}

@media (min-width: 769px) {
  .mobile-bottom-bar {
    display: none;
  }
}
</style>
