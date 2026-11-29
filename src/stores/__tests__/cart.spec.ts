import { nextTick } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { PRODUCTS } from '@/data/products'
import { useCartStore } from '@/stores/cart'

describe('useCartStore', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('adds items, increments/decrements quantities, and removes at zero', () => {
    const cart = useCartStore()
    const candle = PRODUCTS[0]!
    const necklace = PRODUCTS[2]!

    cart.addItem(candle, 1)
    cart.addItem(necklace, 2)

    expect(cart.totalItems).toBe(3)
    expect(cart.distinctCount).toBe(2)
    expect(cart.subtotal).toBe(candle.price + necklace.price * 2)

    cart.incrementItem(candle.id)
    expect(cart.getQuantity(candle.id)).toBe(2)

    cart.decrementItem(candle.id)
    expect(cart.getQuantity(candle.id)).toBe(1)

    cart.decrementItem(candle.id)
    expect(cart.getQuantity(candle.id)).toBe(0)
    expect(cart.distinctCount).toBe(1)
  })

  it('generates a WhatsApp order link reflecting cart items and clears cart', () => {
    const cart = useCartStore()
    const serum = PRODUCTS[4]!
    cart.customerName = 'Valeria'
    cart.addItem(serum, 2)

    expect(cart.whatsappOrderUrl).toContain('https://wa.me/')
    expect(decodeURIComponent(cart.whatsappOrderUrl)).toContain(serum.id)
    expect(cart.orderMessage).toContain(serum.title)
    expect(cart.orderMessage).toContain('Valeria')

    cart.clearCart()
    expect(cart.isEmpty).toBe(true)
    expect(cart.totalItems).toBe(0)
  })

  it('starts empty, clears legacy cart cache, and does not persist items across visits', async () => {
    const cup = PRODUCTS[6]!
    localStorage.setItem(
      'magica_catalog_cart_v1',
      JSON.stringify([{ productId: cup.id, quantity: 2 }]),
    )

    const cart = useCartStore()
    expect(cart.isEmpty).toBe(true)
    expect(localStorage.getItem('magica_catalog_cart_v1')).toBeNull()

    cart.addItem(cup, 2)
    await nextTick()
    expect(localStorage.getItem('magica_catalog_cart_v1')).toBeNull()

    setActivePinia(createPinia())
    const freshCart = useCartStore()
    expect(freshCart.isEmpty).toBe(true)
  })

  it('uses offer price for subtotal and enforces product stock limits', () => {
    const cart = useCartStore()
    const base = PRODUCTS[0]!
    const discountedLimited = {
      ...base,
      id: 'tenis-oferta',
      price: 100,
      isOnSale: true,
      offerPrice: 75,
      stockQuantity: 2,
    }

    cart.addItem(discountedLimited, 5)
    expect(cart.getQuantity('tenis-oferta')).toBe(2)
    expect(cart.subtotal).toBe(150)

    cart.incrementItem('tenis-oferta')
    expect(cart.getQuantity('tenis-oferta')).toBe(2)

    const soldOut = { ...base, id: 'tenis-agotado', stockQuantity: 0 }
    cart.addItem(soldOut, 1)
    expect(cart.getQuantity('tenis-agotado')).toBe(0)
  })

  it('tracks independent color variants of the same product with per-color stock limits', () => {
    const cart = useCartStore()
    const base = PRODUCTS[0]!
    const negro = {
      id: 'v-negro',
      colorName: 'Negro',
      colorSlug: 'negro',
      colorHex: '#1F1F1F',
      imageUrl: '/images/negro.jpg',
      stockQuantity: 4,
    }
    const lila = {
      id: 'v-lila',
      colorName: 'Lila',
      colorSlug: 'lila',
      colorHex: '#C3B1E1',
      imageUrl: '/images/lila.jpg',
      stockQuantity: 1,
    }
    const rosado = {
      id: 'v-rosado',
      colorName: 'Rosado',
      colorSlug: 'rosado',
      colorHex: '#F4A6BE',
      imageUrl: '/images/rosado.jpg',
      stockQuantity: 0,
    }
    const multiColorProduct = {
      ...base,
      id: 'bolso-luna',
      price: 100,
      stockQuantity: 5,
      variants: [negro, lila, rosado],
    }

    cart.addItem(multiColorProduct, 2, negro)
    cart.addItem(multiColorProduct, 3, lila) // capped at 1
    cart.addItem(multiColorProduct, 1, rosado) // blocked because stock is 0

    expect(cart.distinctCount).toBe(2)
    expect(cart.getQuantity('bolso-luna', 'negro')).toBe(2)
    expect(cart.getQuantity('bolso-luna', 'lila')).toBe(1)
    expect(cart.getQuantity('bolso-luna', 'rosado')).toBe(0)
    expect(cart.totalItems).toBe(3)
    expect(cart.subtotal).toBe(300)
    expect(decodeURIComponent(cart.whatsappOrderUrl)).toContain('bolso-luna~negro:2,bolso-luna~lila:1')
  })
})
