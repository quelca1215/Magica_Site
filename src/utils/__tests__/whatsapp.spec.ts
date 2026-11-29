import { describe, expect, it } from 'vitest'
import { PRODUCTS } from '@/data/products'
import {
  buildCardOnlyWhatsAppUrl,
  buildCartOrderMessage,
  buildOrderShareUrl,
  buildProductShareUrl,
  buildSingleProductMessage,
  buildWhatsAppBusinessCatalogUrl,
  buildWhatsAppBusinessProductUrl,
  buildWhatsAppDirectChatUrl,
  buildWhatsAppUrl,
  encodeOrderItemsParam,
  formatPrice,
  normalizeText,
  parseOrderItemsParam,
  resolveProductImageUrl,
  resolveStoreWhatsAppPhone,
  sanitizePhone,
} from '@/utils/whatsapp'

describe('whatsapp & catalog utils', () => {
  it('normalizes accents and case for search matching', () => {
    expect(normalizeText('  Sérum Luminoso Rosa Mosqueta  ')).toBe('serum luminoso rosa mosqueta')
    expect(normalizeText('Peonía Ámbar')).toBe('peonia ambar')
  })

  it('sanitizes phone numbers to digits only', () => {
    expect(sanitizePhone('+57 300-123 4567')).toBe('573001234567')
  })

  it('prepends country code for local numbers without duplicating existing prefixes', () => {
    expect(resolveStoreWhatsAppPhone('75224335', '591')).toBe('59175224335')
    expect(resolveStoreWhatsAppPhone('59175224335', '591')).toBe('59175224335')
    expect(resolveStoreWhatsAppPhone('+57 300 111 2233', '591')).toBe('573001112233')
  })

  it('formats prices cleanly without trailing .00 on whole numbers', () => {
    expect(formatPrice(120)).toBe('Bs. 120')
    expect(formatPrice(120.5)).toBe('Bs. 120.50')
    const formatted = formatPrice(24, 'es-US', 'USD')
    expect(formatted).toContain('24')
  })

  it('builds a single product WhatsApp message with Open Graph URL on public domains', () => {
    const product = PRODUCTS[0]!
    const message = buildSingleProductMessage(product, 2, 'Sofía', 'https://magica-site.vercel.app')

    expect(message).toContain(`https://magica-site.vercel.app/p/${product.id}?qty=2`)
    expect(message).toContain(`2x ${product.title}`)
    expect(message).toContain('*Nombre:* Sofía')
    expect(message).toContain('*Total estimado:*')
  })

  it('builds a bundled cart WhatsApp message for multiple items with notes and order preview URL', () => {
    const first = PRODUCTS[0]!
    const second = PRODUCTS[2]!
    const message = buildCartOrderMessage(
      [
        { product: first, quantity: 1 },
        { product: second, quantity: 2 },
      ],
      first.price + second.price * 2,
      { customerName: 'Camila', note: 'Para regalo', baseUrl: 'https://magica-site.vercel.app' },
    )

    expect(message).toContain('https://magica-site.vercel.app/pedido?items=')
    expect(message).toContain(first.title)
    expect(message).toContain(`2x ${second.title}`)
    expect(message).toContain('*Nombre:* Camila')
    expect(message).toContain('*Nota de entrega:* Para regalo')
  })

  it('builds a valid wa.me URL with encoded text and clean direct chat URL without text', () => {
    const url = buildWhatsAppUrl('+57 300 111 2233', 'Hola Mágica')
    expect(url).toBe('https://wa.me/573001112233?text=Hola%20M%C3%A1gica')
    expect(buildWhatsAppDirectChatUrl('59157184345')).toBe('https://wa.me/59157184345')

    const first = PRODUCTS[0]!
    const second = PRODUCTS[2]!
    const singleCardLink = buildCardOnlyWhatsAppUrl([{ product: first, quantity: 1 }], {
      baseUrl: 'https://magica-site.vercel.app',
      phone: '59157184345',
    })
    expect(singleCardLink).toBe(
      `https://wa.me/59157184345?text=${encodeURIComponent(`https://magica-site.vercel.app/p/${first.id}`)}`,
    )

    const multiCardLink = buildCardOnlyWhatsAppUrl(
      [
        { product: first, quantity: 2 },
        { product: second, quantity: 1 },
      ],
      {
        baseUrl: 'https://magica-site.vercel.app',
        phone: '59157184345',
      },
    )
    expect(multiCardLink).toContain('https://wa.me/59157184345?text=')
    expect(decodeURIComponent(multiCardLink)).toContain(
      `https://magica-site.vercel.app/pedido?items=${first.id}:2,${second.id}:1`,
    )
    expect(decodeURIComponent(multiCardLink)).not.toContain('Total estimado')
  })

  it('builds WhatsApp Business catalog and product links', () => {
    expect(buildWhatsAppBusinessCatalogUrl('59175224335', '')).toBe('https://wa.me/c/59175224335')
    expect(
      buildWhatsAppBusinessCatalogUrl('59175224335', 'https://wa.me/c/59170000000'),
    ).toBe('https://wa.me/c/59170000000')

    const baseProduct = PRODUCTS[0]!
    expect(
      buildWhatsAppBusinessProductUrl(
        { ...baseProduct, whatsappCatalogUrl: '8429104829104' },
        '59175224335',
      ),
    ).toBe('https://wa.me/p/8429104829104/59175224335')

    expect(
      buildWhatsAppBusinessProductUrl(
        { ...baseProduct, whatsappCatalogUrl: 'https://wa.me/p/999999/59175224335' },
        '59175224335',
      ),
    ).toBe('https://wa.me/p/999999/59175224335')
  })

  it('encodes and parses shared order items accurately', () => {
    const first = PRODUCTS[0]!
    const second = PRODUCTS[2]!
    const encoded = encodeOrderItemsParam([
      { product: first, quantity: 2 },
      { product: second, quantity: 1 },
    ])
    expect(encoded).toBe(`${first.id}:2,${second.id}:1`)

    const parsed = parseOrderItemsParam(encoded, PRODUCTS)
    expect(parsed).toHaveLength(2)
    expect(parsed[0]?.product.id).toBe(first.id)
    expect(parsed[0]?.quantity).toBe(2)
    expect(parsed[1]?.product.id).toBe(second.id)
    expect(parsed[1]?.quantity).toBe(1)

    const negro = {
      id: 'v1',
      colorName: 'Negro',
      colorSlug: 'negro',
      colorHex: '#1F1F1F',
      imageUrl: '/images/negro.jpg',
      stockQuantity: 4,
    }
    const lila = {
      id: 'v2',
      colorName: 'Lila',
      colorSlug: 'lila',
      colorHex: '#C3B1E1',
      imageUrl: '/images/lila.jpg',
      stockQuantity: 1,
    }
    const productWithColors = { ...first, id: 'bolso-luna', variants: [negro, lila] }
    const encodedColors = encodeOrderItemsParam([
      { product: productWithColors, quantity: 2, variant: negro },
      { product: productWithColors, quantity: 1, variant: lila },
    ])
    expect(encodedColors).toBe('bolso-luna~negro:2,bolso-luna~lila:1')

    const parsedColors = parseOrderItemsParam(encodedColors, [productWithColors])
    expect(parsedColors).toHaveLength(2)
    expect(parsedColors[0]?.variant?.colorName).toBe('Negro')
    expect(parsedColors[1]?.variant?.colorName).toBe('Lila')
  })

  it('ignores localhost when building public Open Graph share links', () => {
    expect(buildProductShareUrl(PRODUCTS[0]!.id, 1, 'http://localhost:5173')).toBeNull()
    expect(
      buildOrderShareUrl([{ product: PRODUCTS[0]!, quantity: 1 }], undefined, 'http://127.0.0.1:4173'),
    ).toBeNull()
  })

  it('resolves product image URLs against a base origin or preserves absolute URLs', () => {
    expect(resolveProductImageUrl('/images/products/vela-peonia.jpg', 'https://magica.shop')).toBe(
      'https://magica.shop/images/products/vela-peonia.jpg',
    )
    expect(resolveProductImageUrl('https://cdn.example.com/foto.png')).toBe(
      'https://cdn.example.com/foto.png',
    )
  })

  it('formats clean aesthetic cart messages without replacement characters or localhost links', () => {
    const first = PRODUCTS[0]!
    const second = PRODUCTS[1]!
    const message = buildCartOrderMessage(
      [
        { product: first, quantity: 1 },
        { product: second, quantity: 2 },
      ],
      first.price + second.price * 2,
    )

    expect(message).toContain('*MÁGICA · Resumen de Pedido*')
    expect(message).toContain(`*1x ${first.title}*`)
    expect(message).toContain(`*2x ${second.title}*`)
    expect(message).not.toContain('localhost')
    expect(message).not.toContain('\uFFFD')
  })
})
