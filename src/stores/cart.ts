import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  getAvailableStock,
  getCartItemKey,
  getDefaultVariant,
  getEffectivePrice,
  type CartItem,
  type Product,
  type ProductVariant,
} from '@/types/catalog'
import {
  buildCardOnlyWhatsAppUrl,
  buildCartOrderMessage,
  resolveStoreWhatsAppPhone,
} from '@/utils/whatsapp'

const LEGACY_STORAGE_KEY = 'magica_catalog_cart_v1'

function clearLegacyCartCache() {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return
  }
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY)
  } catch {
    // Ignore storage restrictions
  }
}

export const useCartStore = defineStore('cart', () => {
  clearLegacyCartCache()

  const items = ref<CartItem[]>([])
  const isOpen = ref(false)
  const cardSenderItems = ref<CartItem[] | null>(null)
  const customerName = ref('')
  const orderNote = ref('')
  const toastMessage = ref<string | null>(null)
  const lastAddedAt = ref(0)

  let toastTimer: ReturnType<typeof setTimeout> | undefined

  const totalItems = computed(() => items.value.reduce((sum, item) => sum + item.quantity, 0))

  const distinctCount = computed(() => items.value.length)

  const subtotal = computed(() =>
    items.value.reduce((sum, item) => sum + getEffectivePrice(item.product) * item.quantity, 0),
  )

  const isEmpty = computed(() => items.value.length === 0)

  const orderMessage = computed(() =>
    buildCartOrderMessage(items.value, subtotal.value, {
      customerName: customerName.value,
      note: orderNote.value,
    }),
  )

  const whatsappOrderUrl = computed(() =>
    buildCardOnlyWhatsAppUrl(items.value, {
      customerName: customerName.value,
      phone: resolveStoreWhatsAppPhone(),
    }),
  )

  function showToast(message: string) {
    toastMessage.value = message
    if (toastTimer) {
      clearTimeout(toastTimer)
    }
    toastTimer = setTimeout(() => {
      toastMessage.value = null
    }, 3200)
  }

  function dismissToast() {
    if (toastTimer) {
      clearTimeout(toastTimer)
    }
    toastMessage.value = null
  }

  function findItemIndex(itemKeyOrProductId: string, variantSlug?: string | null): number {
    const key = variantSlug ? getCartItemKey(itemKeyOrProductId, variantSlug) : itemKeyOrProductId
    return items.value.findIndex(
      (item) => getCartItemKey(item.product.id, item.variant) === key,
    )
  }

  function getQuantity(productId: string, variantSlug?: string | null): number {
    if (variantSlug !== undefined) {
      const idx = findItemIndex(productId, variantSlug)
      return idx !== -1 ? (items.value[idx]?.quantity ?? 0) : 0
    }
    const idx = findItemIndex(productId)
    if (idx !== -1) {
      return items.value[idx]?.quantity ?? 0
    }
    return items.value
      .filter((item) => item.product.id === productId)
      .reduce((sum, item) => sum + item.quantity, 0)
  }

  function addItem(product: Product, quantity: number = 1, variant?: ProductVariant | null) {
    const resolvedVariant =
      variant !== undefined ? variant : (getDefaultVariant(product) ?? undefined)
    const maxStock = getAvailableStock(product, resolvedVariant)
    const displayLabel = resolvedVariant
      ? `${product.title} (${resolvedVariant.colorName})`
      : product.title

    if (maxStock <= 0) {
      showToast(`"${displayLabel}" está agotado`)
      return
    }

    const safeQty = Math.max(1, Math.floor(quantity))
    const key = getCartItemKey(product.id, resolvedVariant)
    const existing = items.value.find(
      (item) => getCartItemKey(item.product.id, item.variant) === key,
    )

    if (existing) {
      const nextQty = Math.min(maxStock, existing.quantity + safeQty)
      if (nextQty === existing.quantity) {
        showToast(`Stock máximo disponible (${maxStock} u.)`)
        return
      }
      existing.quantity = nextQty
    } else {
      items.value.push({
        product,
        quantity: Math.min(maxStock, safeQty),
        ...(resolvedVariant ? { variant: resolvedVariant } : {}),
      })
    }

    lastAddedAt.value = Date.now()
    showToast(`"${displayLabel}" agregado al carrito`)
  }

  function incrementItem(itemKeyOrProductId: string, variantSlug?: string | null) {
    const idx = findItemIndex(itemKeyOrProductId, variantSlug)
    const existing = idx !== -1 ? items.value[idx] : undefined
    if (existing) {
      const maxStock = getAvailableStock(existing.product, existing.variant)
      if (existing.quantity >= maxStock) {
        showToast(`Stock máximo disponible (${maxStock} u.)`)
        return
      }
      existing.quantity += 1
      lastAddedAt.value = Date.now()
    }
  }

  function decrementItem(itemKeyOrProductId: string, variantSlug?: string | null) {
    const idx = findItemIndex(itemKeyOrProductId, variantSlug)
    if (idx === -1) return

    const existing = items.value[idx]
    if (!existing) return

    if (existing.quantity > 1) {
      existing.quantity -= 1
    } else {
      items.value.splice(idx, 1)
    }
  }

  function removeItem(itemKeyOrProductId: string, variantSlug?: string | null) {
    const key = variantSlug ? getCartItemKey(itemKeyOrProductId, variantSlug) : itemKeyOrProductId
    items.value = items.value.filter(
      (item) => getCartItemKey(item.product.id, item.variant) !== key,
    )
  }

  function clearCart() {
    items.value = []
  }

  function openCart() {
    isOpen.value = true
  }

  function closeCart() {
    isOpen.value = false
  }

  function openCardSender(targetItems?: CartItem[]) {
    const source = targetItems && targetItems.length > 0 ? targetItems : items.value
    if (source.length === 0) return
    cardSenderItems.value = source.map((entry) => ({
      product: entry.product,
      quantity: entry.quantity,
      ...(entry.variant ? { variant: entry.variant } : {}),
    }))
    isOpen.value = false
  }

  function closeCardSender() {
    cardSenderItems.value = null
  }

  function rehydrateFromCatalog(liveProducts: Product[]) {
    if (liveProducts.length === 0 || items.value.length === 0) return

    const productMap = new Map(liveProducts.map((product) => [product.id, product]))
    items.value = items.value.map((entry) => {
      const fresh = productMap.get(entry.product.id)
      if (!fresh) return entry
      const freshVariant = entry.variant
        ? fresh.variants?.find((v) => v.colorSlug === entry.variant?.colorSlug)
        : undefined
      return {
        product: fresh,
        quantity: entry.quantity,
        ...(freshVariant ? { variant: freshVariant } : entry.variant ? { variant: entry.variant } : {}),
      }
    })
  }

  return {
    items,
    isOpen,
    cardSenderItems,
    customerName,
    orderNote,
    toastMessage,
    lastAddedAt,
    totalItems,
    distinctCount,
    subtotal,
    isEmpty,
    orderMessage,
    whatsappOrderUrl,
    getQuantity,
    addItem,
    incrementItem,
    decrementItem,
    removeItem,
    clearCart,
    openCart,
    closeCart,
    openCardSender,
    closeCardSender,
    rehydrateFromCatalog,
    dismissToast,
  }
})
