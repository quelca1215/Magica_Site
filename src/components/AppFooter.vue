<script setup lang="ts">
import { nextTick, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import BrandLogo from '@/components/BrandLogo.vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { useIntro } from '@/composables/useIntro'
import { storeConfig } from '@/config/store'

const footerRef = ref<HTMLElement | null>(null)
const { isIntroRevealed } = useIntro()
let ctx: gsap.Context | undefined

watch(isIntroRevealed, async (revealed) => {
  if (!revealed || !footerRef.value || prefersReducedMotion()) return

  await nextTick()

  if (!ctx) {
    ctx = gsap.context(() => {}, footerRef.value)
  }

  ctx.add(() => {
    gsap.fromTo(
      footerRef.value,
      { autoAlpha: 0, y: 18 },
      {
        autoAlpha: 1,
        y: 0,
        duration: 0.65,
        delay: 0.45,
        ease: 'power3.out',
        clearProps: 'transform,opacity,visibility',
      },
    )
  })
})

onUnmounted(() => {
  ctx?.revert()
})
</script>

<template>
  <footer ref="footerRef" class="app-footer" :class="{ 'is-intro-hidden': !isIntroRevealed }">
    <div class="container app-footer__inner">
      <div class="app-footer__brand">
        <BrandLogo size="footer" />
        <div>
          <strong class="app-footer__name">{{ storeConfig.brandName }}</strong>
          <p class="app-footer__tagline">{{ storeConfig.tagline }}</p>
        </div>
      </div>

      <div class="app-footer__right">
        <p class="app-footer__note">
          Pedidos atendidos directamente vía WhatsApp · {{ new Date().getFullYear() }}
        </p>
        <RouterLink
          to="/login"
          class="app-footer__admin"
          title="Acceso solo para administrador de la tienda"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <span>Acceso tienda</span>
        </RouterLink>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.app-footer {
  margin-top: auto;
  padding: 2.25rem 0;
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-surface);
}

.app-footer__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1.25rem;
}

.app-footer__brand {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.app-footer__name {
  display: block;
  font-size: 0.92rem;
  letter-spacing: 0.14em;
  color: var(--ink-primary);
}

.app-footer__tagline {
  font-size: 0.84rem;
  color: var(--ink-secondary);
}

.app-footer__right {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.app-footer__note {
  font-size: 0.82rem;
  color: var(--ink-muted);
}

.app-footer__admin {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--ink-muted);
  opacity: 0.58;
  padding: 0.22rem 0.55rem;
  border-radius: var(--radius-pill);
  transition:
    opacity 0.18s ease,
    color 0.18s ease,
    background-color 0.18s ease;
}

.app-footer__admin:hover {
  opacity: 1;
  color: var(--color-5);
  background: var(--color-2);
}

@media (max-width: 640px) {
  .app-footer {
    padding: 2rem 0 calc(5.25rem + env(safe-area-inset-bottom));
  }

  .app-footer__inner {
    flex-direction: column;
    align-items: flex-start;
    gap: 1rem;
  }
}
</style>
