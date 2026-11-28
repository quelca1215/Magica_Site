<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { gsap, prefersReducedMotion } from '@/composables/useGsap'
import { useCartStore } from '@/stores/cart'
import {
  canNativeShareFiles,
  copyBlobToClipboard,
  downloadBlob,
  generateOrderCardBundle,
  shareCardFilesOnly,
  type GeneratedOrderBundle,
} from '@/utils/orderCardCanvas'
import { buildWhatsAppDirectChatUrl, formatPrice } from '@/utils/whatsapp'

type SendMode = 'album' | 'collage'

const cart = useCartStore()
const panelRef = ref<HTMLElement | null>(null)
const trackRef = ref<HTMLElement | null>(null)

const isGenerating = ref(false)
const bundle = ref<GeneratedOrderBundle | null>(null)
const cardUrls = ref<string[]>([])
const collageUrl = ref<string | null>(null)
const activeSlide = ref(0)
const sendMode = ref<SendMode>('album')
const supportsNativeShare = ref(false)
const imageCopied = ref(false)
const statusFeedback = ref<string | null>(null)

let modalCtx: gsap.Context | undefined
let feedbackTimer: ReturnType<typeof setTimeout> | undefined

const items = computed(() => cart.cardSenderItems ?? [])
const isOpen = computed(() => items.value.length > 0)
const hasMultipleItems = computed(() => items.value.length > 1)
const totalUnits = computed(() => items.value.reduce((sum, entry) => sum + entry.quantity, 0))
const totalAmount = computed(() =>
  items.value.reduce((sum, entry) => sum + entry.product.price * entry.quantity, 0),
)
const directChatUrl = computed(() => buildWhatsAppDirectChatUrl())

const activePreviewUrls = computed(() => {
  if (sendMode.value === 'collage' && collageUrl.value) {
    return [collageUrl.value]
  }
  return cardUrls.value
})

const filesToSend = computed<File[]>(() => {
  if (!bundle.value) return []
  if (sendMode.value === 'collage' || bundle.value.cards.length === 1) {
    return [bundle.value.cards.length === 1 ? bundle.value.cards[0]!.file : bundle.value.collageFile]
  }
  return bundle.value.cards.map((entry) => entry.file)
})

const primaryBlobForClipboard = computed<Blob | null>(() => {
  if (!bundle.value) return null
  if (bundle.value.cards.length === 1) {
    return bundle.value.cards[0]!.blob
  }
  if (sendMode.value === 'collage') {
    return bundle.value.collageBlob
  }
  return bundle.value.cards[activeSlide.value]?.blob ?? bundle.value.collageBlob
})

function setFeedback(message: string) {
  statusFeedback.value = message
  if (feedbackTimer) clearTimeout(feedbackTimer)
  feedbackTimer = setTimeout(() => {
    statusFeedback.value = null
  }, 5500)
}

function revokePreviewUrls() {
  if (typeof URL === 'undefined') return
  for (const url of cardUrls.value) {
    URL.revokeObjectURL(url)
  }
  if (collageUrl.value) {
    URL.revokeObjectURL(collageUrl.value)
  }
  cardUrls.value = []
  collageUrl.value = null
}

function scrollToSlide(index: number) {
  const clamped = Math.max(0, Math.min(activePreviewUrls.value.length - 1, index))
  activeSlide.value = clamped
  if (!trackRef.value) return
  const slideWidth = trackRef.value.clientWidth
  trackRef.value.scrollTo({
    left: clamped * slideWidth,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  })
}

function handleTrackScroll() {
  if (!trackRef.value || trackRef.value.clientWidth === 0) return
  const index = Math.round(trackRef.value.scrollLeft / trackRef.value.clientWidth)
  if (index !== activeSlide.value) {
    activeSlide.value = Math.max(0, Math.min(activePreviewUrls.value.length - 1, index))
  }
}

async function prepareCards() {
  if (items.value.length === 0) return

  revokePreviewUrls()
  bundle.value = null
  imageCopied.value = false
  statusFeedback.value = null
  activeSlide.value = 0
  isGenerating.value = true

  try {
    const generated = await generateOrderCardBundle(items.value, totalAmount.value, {
      customerName: cart.customerName,
      note: cart.orderNote,
    })

    bundle.value = generated

    if (typeof URL !== 'undefined') {
      cardUrls.value = generated.cards.map((entry) => URL.createObjectURL(entry.blob))
      collageUrl.value = URL.createObjectURL(generated.collageBlob)
    }

    const albumFiles = generated.cards.map((entry) => entry.file)
    supportsNativeShare.value = canNativeShareFiles(albumFiles)

    // En móvil usamos álbum de tarjetas individuales; en PC por defecto collage (1 solo Ctrl+V)
    sendMode.value =
      supportsNativeShare.value || generated.cards.length === 1 ? 'album' : 'collage'

    // En PC copiamos automáticamente la imagen al portapapeles para pegar sin texto
    if (!supportsNativeShare.value) {
      const targetBlob =
        generated.cards.length === 1 ? generated.cards[0]!.blob : generated.collageBlob
      imageCopied.value = await copyBlobToClipboard(targetBlob)
    }
  } catch {
    setFeedback('No se pudieron generar las tarjetas visuales en este dispositivo.')
  } finally {
    isGenerating.value = false
  }
}

async function handleNativeShareToWhatsApp() {
  const files = filesToSend.value
  if (files.length === 0) return

  const result = await shareCardFilesOnly(files)
  if (result === 'shared') {
    setFeedback('Tarjetas enviadas. ¡Gracias por tu pedido!')
    return
  }
  if (result === 'unsupported') {
    await handleCopyAndOpenChat()
  }
}

async function handleCopyAndOpenChat() {
  const blob = primaryBlobForClipboard.value
  if (blob) {
    const copied = await copyBlobToClipboard(blob)
    imageCopied.value = copied
    if (copied) {
      setFeedback('Tarjeta copiada. En WhatsApp solo presiona Pegar (Ctrl+V) y Enviar.')
    } else {
      handleDownloadAll()
      setFeedback('Tarjeta guardada. Adjunta la imagen en el chat de WhatsApp que se abrió.')
    }
  }

  if (typeof window !== 'undefined') {
    window.open(directChatUrl.value, '_blank', 'noopener,noreferrer')
  }
}

async function handleCopyCurrentCard() {
  const blob = primaryBlobForClipboard.value
  if (!blob) return
  const copied = await copyBlobToClipboard(blob)
  imageCopied.value = copied
  if (copied) {
    setFeedback('Imagen copiada al portapapeles. Pégala directo en WhatsApp.')
  } else {
    setFeedback('Tu navegador no permite copiar imágenes; usa "Descargar tarjeta(s)".')
  }
}

function handleDownloadAll() {
  if (!bundle.value) return
  if (sendMode.value === 'collage' && bundle.value.cards.length > 1) {
    downloadBlob(bundle.value.collageBlob, 'pedido-magica.png')
    setFeedback('Tarjeta resumen descargada como "pedido-magica.png".')
    return
  }

  bundle.value.cards.forEach((entry, idx) => {
    setTimeout(() => {
      downloadBlob(entry.blob, entry.filename)
    }, idx * 180)
  })
  setFeedback(
    bundle.value.cards.length === 1
      ? 'Tarjeta descargada lista para enviar por WhatsApp.'
      : `${bundle.value.cards.length} tarjetas descargadas listas para enviar como álbum.`,
  )
}

function handleSaveAndOpenWhatsApp() {
  handleDownloadAll()
  if (typeof window !== 'undefined') {
    window.open(directChatUrl.value, '_blank', 'noopener,noreferrer')
  }
}

function switchMode(mode: SendMode) {
  sendMode.value = mode
  activeSlide.value = 0
  if (trackRef.value) {
    trackRef.value.scrollTo({ left: 0, behavior: 'auto' })
  }
  if (!supportsNativeShare.value && primaryBlobForClipboard.value) {
    void copyBlobToClipboard(primaryBlobForClipboard.value).then((ok) => {
      imageCopied.value = ok
    })
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (!isOpen.value) return
  if (event.key === 'Escape') {
    cart.closeCardSender()
  } else if (event.key === 'ArrowRight' && activePreviewUrls.value.length > 1) {
    scrollToSlide(activeSlide.value + 1)
  } else if (event.key === 'ArrowLeft' && activePreviewUrls.value.length > 1) {
    scrollToSlide(activeSlide.value - 1)
  }
}

watch(isOpen, async (open) => {
  if (typeof document !== 'undefined') {
    document.body.style.overflow = open ? 'hidden' : ''
  }

  if (!open) {
    revokePreviewUrls()
    bundle.value = null
    statusFeedback.value = null
    imageCopied.value = false
    return
  }

  await nextTick()
  if (panelRef.value && !prefersReducedMotion()) {
    modalCtx?.revert()
    modalCtx = gsap.context(() => {
      gsap.fromTo(
        panelRef.value,
        { opacity: 0, scale: 0.95, y: 20 },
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

  await prepareCards()
})

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', handleKeydown)
}

onUnmounted(() => {
  revokePreviewUrls()
  modalCtx?.revert()
  if (feedbackTimer) clearTimeout(feedbackTimer)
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
      class="cards-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-cards-title"
      @click.self="cart.closeCardSender()"
    >
      <div ref="panelRef" class="cards-panel">
        <div class="cards-grabber" aria-hidden="true"></div>

        <header class="cards-header">
          <div>
            <span class="cards-eyebrow">Solo tarjetas · Sin texto</span>
            <h2 id="order-cards-title" class="cards-title">
              {{
                items.length === 1
                  ? 'Tarjeta de tu producto'
                  : `Álbum de ${items.length} tarjetas (${totalUnits} u.)`
              }}
            </h2>
          </div>

          <button
            type="button"
            class="cards-close"
            aria-label="Cerrar vista de tarjetas"
            @click="cart.closeCardSender()"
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
        </header>

        <div class="cards-body">
          <div v-if="hasMultipleItems && !isGenerating" class="mode-switch" role="tablist">
            <button
              type="button"
              role="tab"
              class="mode-switch__btn"
              :class="{ 'is-active': sendMode === 'album' }"
              :aria-selected="sendMode === 'album'"
              @click="switchMode('album')"
            >
              Carrusel ({{ items.length }} tarjetas)
            </button>
            <button
              type="button"
              role="tab"
              class="mode-switch__btn"
              :class="{ 'is-active': sendMode === 'collage' }"
              :aria-selected="sendMode === 'collage'"
              @click="switchMode('collage')"
            >
              1 Tarjeta resumen
            </button>
          </div>

          <div v-if="isGenerating" class="cards-loading" role="status" aria-live="polite">
            <div class="cards-spinner" aria-hidden="true"></div>
            <p>Preparando {{ items.length === 1 ? 'tu tarjeta visual' : 'tus tarjetas visuales' }}...</p>
          </div>

          <div v-else-if="activePreviewUrls.length > 0" class="carousel-stage">
            <div ref="trackRef" class="carousel-track" @scroll.passive="handleTrackScroll">
              <div
                v-for="(url, idx) in activePreviewUrls"
                :key="url"
                class="carousel-slide"
              >
                <img
                  :src="url"
                  :alt="`Tarjeta visual ${idx + 1} del pedido`"
                  class="carousel-slide__img"
                />
              </div>
            </div>

            <template v-if="activePreviewUrls.length > 1">
              <button
                type="button"
                class="carousel-nav carousel-nav--prev"
                :disabled="activeSlide === 0"
                aria-label="Tarjeta anterior"
                @click="scrollToSlide(activeSlide - 1)"
              >
                ‹
              </button>
              <button
                type="button"
                class="carousel-nav carousel-nav--next"
                :disabled="activeSlide === activePreviewUrls.length - 1"
                aria-label="Siguiente tarjeta"
                @click="scrollToSlide(activeSlide + 1)"
              >
                ›
              </button>

              <div class="carousel-dots" role="tablist" aria-label="Seleccionar tarjeta">
                <button
                  v-for="(_, idx) in activePreviewUrls"
                  :key="idx"
                  type="button"
                  class="carousel-dot"
                  :class="{ 'is-active': idx === activeSlide }"
                  :aria-label="`Ver tarjeta ${idx + 1}`"
                  @click="scrollToSlide(idx)"
                ></button>
              </div>
            </template>
          </div>

          <p v-if="statusFeedback" class="cards-feedback" role="status" aria-live="polite">
            {{ statusFeedback }}
          </p>
          <p v-else-if="!isGenerating && imageCopied" class="cards-hint cards-hint--ready">
            ✓ Imagen copiada al portapapeles. Al abrir WhatsApp solo presiona
            <strong>Pegar (Ctrl+V)</strong> y envía sin escribir nada.
          </p>
          <p v-else-if="!isGenerating && supportsNativeShare" class="cards-hint">
            {{
              sendMode === 'album' && items.length > 1
                ? 'WhatsApp agrupará todas las tarjetas en un álbum deslizable sin texto.'
                : 'Se enviará únicamente la tarjeta visual a WhatsApp, sin mensaje de texto.'
            }}
          </p>
        </div>

        <footer class="cards-footer">
          <div class="cards-total-bar">
            <span>Total estimado ({{ totalUnits }} {{ totalUnits === 1 ? 'u.' : 'u.' }})</span>
            <strong class="tabular-nums">{{ formatPrice(totalAmount) }}</strong>
          </div>

          <button
            v-if="supportsNativeShare"
            type="button"
            class="cards-cta-primary"
            :disabled="isGenerating"
            @click="handleNativeShareToWhatsApp"
          >
            <svg
              width="19"
              height="19"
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
            <span>
              {{
                sendMode === 'album' && items.length > 1
                  ? `Enviar ${items.length} tarjetas por WhatsApp`
                  : 'Enviar tarjeta por WhatsApp'
              }}
            </span>
          </button>

          <button
            v-else
            type="button"
            class="cards-cta-primary"
            :disabled="isGenerating"
            @click="handleCopyAndOpenChat"
          >
            <svg
              width="19"
              height="19"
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
            <span>Abrir WhatsApp (pegar tarjeta)</span>
          </button>

          <div class="cards-secondary-row">
            <button
              v-if="supportsNativeShare"
              type="button"
              class="cards-cta-secondary"
              :disabled="isGenerating"
              @click="handleSaveAndOpenWhatsApp"
            >
              Guardar y abrir tu chat
            </button>
            <button
              v-else
              type="button"
              class="cards-cta-secondary"
              :disabled="isGenerating"
              @click="handleCopyCurrentCard"
            >
              {{ imageCopied ? '✓ Copiada' : 'Copiar imagen' }}
            </button>

            <button
              type="button"
              class="cards-cta-secondary"
              :disabled="isGenerating"
              @click="handleDownloadAll"
            >
              {{
                sendMode === 'album' && items.length > 1
                  ? `Descargar ${items.length} PNG`
                  : 'Descargar PNG'
              }}
            </button>
          </div>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.cards-overlay {
  position: fixed;
  inset: 0;
  z-index: 80;
  padding: 1rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(74, 78, 105, 0.52);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.cards-panel {
  width: 100%;
  max-width: 520px;
  max-height: 92vh;
  display: flex;
  flex-direction: column;
  border-radius: 26px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-modal);
  overflow: hidden;
}

.cards-grabber {
  display: none;
  width: 44px;
  height: 5px;
  border-radius: var(--radius-pill);
  background: rgba(74, 78, 105, 0.22);
  margin: 0.6rem auto 0;
}

.cards-header {
  padding: 1.1rem 1.35rem;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--color-2);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
}

.cards-eyebrow {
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

.cards-title {
  font-size: 1.12rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.cards-close {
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

.cards-close:hover {
  background: var(--color-3);
  color: var(--color-5);
}

.cards-body {
  flex: 1;
  overflow-y: auto;
  padding: 1rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.mode-switch {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
  padding: 0.28rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  border: 1px solid var(--border-subtle);
}

.mode-switch__btn {
  height: 34px;
  border-radius: var(--radius-pill);
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink-secondary);
  transition:
    background-color 0.2s ease,
    color 0.2s ease;
}

.mode-switch__btn.is-active {
  background: var(--color-5);
  color: var(--color-1);
}

.cards-loading {
  min-height: 280px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.85rem;
  color: var(--ink-secondary);
  font-size: 0.9rem;
  font-weight: 600;
}

.cards-spinner {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 3px solid var(--color-3);
  border-top-color: var(--color-5);
  animation: spin 0.75s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.carousel-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.carousel-track {
  display: flex;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  border-radius: var(--radius-md);
  background: var(--color-2);
  border: 1px solid var(--border-subtle);
}

.carousel-track::-webkit-scrollbar {
  display: none;
}

.carousel-slide {
  flex: 0 0 100%;
  scroll-snap-align: center;
  padding: 0.5rem;
  display: flex;
  align-items: center;
  justify-content: center;
}

.carousel-slide__img {
  width: 100%;
  max-height: 46vh;
  object-fit: contain;
  border-radius: calc(var(--radius-md) - 4px);
}

.carousel-nav {
  position: absolute;
  top: 44%;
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
  transition:
    background-color 0.18s ease,
    opacity 0.18s ease;
}

.carousel-nav:hover:not(:disabled) {
  background: var(--color-3);
}

.carousel-nav:disabled {
  opacity: 0.3;
  cursor: default;
}

.carousel-nav--prev {
  left: 0.65rem;
}

.carousel-nav--next {
  right: 0.65rem;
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

.cards-hint,
.cards-feedback {
  font-size: 0.8rem;
  line-height: 1.45;
  padding: 0.6rem 0.85rem;
  border-radius: var(--radius-sm);
  background: var(--color-2);
  color: var(--ink-secondary);
  text-align: center;
}

.cards-hint--ready,
.cards-feedback {
  background: rgba(255, 214, 224, 0.45);
  border: 1px solid var(--color-3);
  color: var(--color-5);
  font-weight: 600;
}

.cards-footer {
  padding: 0.95rem 1.25rem calc(1.1rem + env(safe-area-inset-bottom));
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.cards-total-bar {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 0.88rem;
  color: var(--ink-secondary);
}

.cards-total-bar strong {
  font-size: 1.25rem;
  color: var(--ink-primary);
}

.cards-cta-primary {
  height: 48px;
  border-radius: var(--radius-pill);
  background: var(--color-5);
  color: var(--color-1);
  font-size: 0.94rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  box-shadow: 0 10px 24px -8px rgba(84, 40, 131, 0.36);
  transition:
    background-color 0.2s ease,
    color 0.2s ease,
    transform 0.15s ease;
}

.cards-cta-primary:hover:not(:disabled) {
  background: var(--color-3);
  color: var(--color-5);
  transform: translateY(-1px);
}

.cards-cta-primary:active:not(:disabled) {
  transform: scale(0.98);
}

.cards-cta-primary:disabled {
  opacity: 0.65;
  cursor: wait;
}

.cards-secondary-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}

.cards-cta-secondary {
  height: 40px;
  padding: 0 0.75rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--color-2);
  color: var(--color-5);
  font-size: 0.8rem;
  font-weight: 600;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease;
}

.cards-cta-secondary:hover:not(:disabled) {
  border-color: var(--color-4);
  background: var(--color-3);
}

@media (max-width: 600px) {
  .cards-overlay {
    padding: 0;
    align-items: flex-end;
  }

  .cards-panel {
    max-height: 92vh;
    border-radius: 24px 24px 0 0;
    border-bottom: 0;
  }

  .cards-grabber {
    display: block;
  }

  .carousel-slide__img {
    max-height: 44vh;
  }
}
</style>
