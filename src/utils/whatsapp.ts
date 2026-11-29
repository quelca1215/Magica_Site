import { storeConfig } from '@/config/store'
import {
  getCartItemKey,
  getEffectivePrice,
  type CartItem,
  type Product,
  type ProductVariant,
} from '@/types/catalog'

const LOCALHOST_PATTERN = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function formatPrice(
  amount: number,
  locale: string = storeConfig.locale,
  currency: string = storeConfig.currency,
): string {
  const isBoliviano =
    currency === 'BOB' || currency === 'BOL' || currency === 'Bs.' || currency === 'Bs'

  if (isBoliviano) {
    const formattedNumber = new Intl.NumberFormat(locale, {
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount)
    return `${storeConfig.currencySymbol} ${formattedNumber}`
  }

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function sanitizePhone(phone: string): string {
  return phone.replace(/\D/g, '')
}

export function resolveStoreWhatsAppPhone(
  phone: string = storeConfig.whatsappPhone,
  countryCode: string = storeConfig.whatsappCountryCode,
): string {
  const digits = sanitizePhone(phone)
  const code = sanitizePhone(countryCode)
  if (!digits) return ''
  if (code && !digits.startsWith(code) && digits.length <= 9) {
    return `${code}${digits}`
  }
  return digits
}

export function resolvePublicSiteUrl(overrideBaseUrl?: string): string | null {
  const candidate = (
    overrideBaseUrl ??
    storeConfig.siteUrl ??
    (typeof window !== 'undefined' && window.location ? window.location.origin : '')
  ).trim()

  if (!candidate || !/^https?:\/\//i.test(candidate)) {
    return null
  }
  if (LOCALHOST_PATTERN.test(candidate)) {
    return null
  }

  return candidate.replace(/\/+$/, '')
}

export function resolveProductImageUrl(imagePath: string, baseUrl?: string): string | null {
  const trimmed = imagePath.trim()
  if (!trimmed) return null
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed
  }

  const origin =
    baseUrl ??
    (typeof window !== 'undefined' && window.location ? window.location.origin : undefined)

  if (!origin || !/^https?:\/\//i.test(origin)) {
    return null
  }

  const normalizedOrigin = origin.replace(/\/+$/, '')
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return `${normalizedOrigin}${normalizedPath}`
}

export function encodeOrderItemsParam(items: CartItem[]): string {
  return items
    .filter((item) => item.quantity > 0)
    .map(
      (item) =>
        `${getCartItemKey(item.product.id, item.variant)}:${Math.max(1, Math.floor(item.quantity))}`,
    )
    .join(',')
}

export function parseOrderItemsParam(raw: string, products: Product[]): CartItem[] {
  const trimmed = raw.trim()
  if (!trimmed) return []

  const productMap = new Map(products.map((product) => [product.id, product]))
  const parsed: CartItem[] = []

  for (const segment of trimmed.split(',')) {
    const [rawKey, rawQty] = segment.split(':')
    const [rawId, rawColorSlug] = (rawKey ?? '').split('~')
    const id = (rawId ?? '').trim()
    const colorSlug = (rawColorSlug ?? '').trim()
    const product = productMap.get(id)
    if (!product) continue
    const qty = Math.max(1, Math.min(99, Math.floor(Number(rawQty) || 1)))
    const variant = colorSlug
      ? product.variants?.find((v) => v.colorSlug === colorSlug)
      : undefined
    parsed.push({
      product,
      quantity: qty,
      ...(variant ? { variant } : {}),
    })
  }

  return parsed
}

export function buildProductShareUrl(
  productId: string,
  quantity: number = 1,
  baseUrl?: string,
  variantSlug?: string | null,
): string | null {
  const origin = resolvePublicSiteUrl(baseUrl)
  if (!origin) return null
  const safeQty = Math.max(1, Math.floor(quantity))
  const params = new URLSearchParams()
  if (safeQty > 1) params.set('qty', String(safeQty))
  if (variantSlug?.trim()) params.set('color', variantSlug.trim())
  const query = params.toString()
  return `${origin}/p/${encodeURIComponent(productId)}${query ? `?${query}` : ''}`
}

export function buildOrderShareUrl(
  items: CartItem[],
  options?: { customerName?: string },
  baseUrl?: string,
): string | null {
  if (items.length === 0) return null

  if (items.length === 1 && items[0]) {
    const singleUrl = buildProductShareUrl(
      items[0].product.id,
      items[0].quantity,
      baseUrl,
      items[0].variant?.colorSlug,
    )
    if (!singleUrl) return null
    const trimmedName = options?.customerName?.trim()
    if (!trimmedName) return singleUrl
    const sep = singleUrl.includes('?') ? '&' : '?'
    return `${singleUrl}${sep}cliente=${encodeURIComponent(trimmedName)}`
  }

  const origin = resolvePublicSiteUrl(baseUrl)
  if (!origin) return null

  const encodedItems = encodeOrderItemsParam(items)
  if (!encodedItems) return null

  const trimmedName = options?.customerName?.trim()
  const nameQuery = trimmedName ? `&cliente=${encodeURIComponent(trimmedName)}` : ''

  return `${origin}/pedido?items=${encodedItems}${nameQuery}`
}

export function buildWhatsAppBusinessCatalogUrl(
  phone: string = resolveStoreWhatsAppPhone(),
  customCatalogUrl: string = storeConfig.whatsappBusinessCatalogUrl,
): string {
  const custom = customCatalogUrl.trim()
  if (/^https?:\/\//i.test(custom)) {
    return custom
  }
  const digits = sanitizePhone(phone)
  return `https://wa.me/c/${digits}`
}

export function buildWhatsAppBusinessProductUrl(
  product: Product,
  phone: string = resolveStoreWhatsAppPhone(),
): string | null {
  const raw = product.whatsappCatalogUrl?.trim()
  if (!raw) return null
  if (/^https?:\/\//i.test(raw)) {
    return raw
  }
  const itemId = raw.replace(/\D/g, '')
  const digits = sanitizePhone(phone)
  if (!itemId || !digits) return null
  return `https://wa.me/p/${itemId}/${digits}`
}

export function buildSingleProductMessage(
  product: Product,
  quantity: number = 1,
  customerName?: string,
  baseUrl?: string,
  variant?: ProductVariant | null,
): string {
  const safeQty = Math.max(1, Math.floor(quantity))
  const unitPrice = getEffectivePrice(product)
  const total = unitPrice * safeQty
  const shareUrl = buildProductShareUrl(product.id, safeQty, baseUrl, variant?.colorSlug)

  const lines: string[] = []

  if (shareUrl) {
    lines.push(shareUrl, '')
  }

  const offerTag = product.isOnSale ? ' _(Oferta)_' : ''
  const colorSuffix = variant ? ` (${variant.colorName})` : ''
  lines.push(
    `*${storeConfig.brandName} · Pedido*`,
    '────────────────────',
    `• *${safeQty}x ${product.title}${colorSuffix}*${offerTag}`,
    `  ${formatPrice(unitPrice)} c/u — Subtotal: *${formatPrice(total)}*`,
    '────────────────────',
    `*Total estimado:* *${formatPrice(total)}*`,
  )

  const trimmedName = customerName?.trim()
  if (trimmedName) {
    lines.push(`*Nombre:* ${trimmedName}`)
  }

  lines.push('', '¿Me confirmas disponibilidad y métodos de pago? ¡Gracias!')
  return lines.join('\n')
}

export function buildCartOrderMessage(
  items: CartItem[],
  total: number,
  options?: { customerName?: string; note?: string; baseUrl?: string },
): string {
  if (items.length === 0) {
    return `Hola *${storeConfig.brandName}*, me gustaría consultar sobre los productos de tu catálogo.`
  }

  if (items.length === 1) {
    const onlyItem = items[0]
    if (onlyItem) {
      const base = buildSingleProductMessage(
        onlyItem.product,
        onlyItem.quantity,
        options?.customerName,
        options?.baseUrl,
        onlyItem.variant,
      )
      const trimmedNote = options?.note?.trim()
      if (!trimmedNote) {
        return base
      }
      return `${base}\n*Nota:* ${trimmedNote}`
    }
  }

  const orderShareUrl = buildOrderShareUrl(items, options, options?.baseUrl)
  const lines: string[] = []

  if (orderShareUrl) {
    lines.push(orderShareUrl, '')
  }

  lines.push(`*${storeConfig.brandName} · Resumen de Pedido*`, '────────────────────')

  for (const item of items) {
    const unitPrice = getEffectivePrice(item.product)
    const lineTotal = unitPrice * item.quantity
    const offerTag = item.product.isOnSale ? ' _(Oferta)_' : ''
    const colorSuffix = item.variant ? ` (${item.variant.colorName})` : ''
    lines.push(`• *${item.quantity}x ${item.product.title}${colorSuffix}*${offerTag}`)
    lines.push(`  ${formatPrice(unitPrice)} c/u — Subtotal: *${formatPrice(lineTotal)}*`)
  }

  lines.push('────────────────────', `*Total estimado:* *${formatPrice(total)}*`)

  const trimmedName = options?.customerName?.trim()
  if (trimmedName) {
    lines.push(`*Nombre:* ${trimmedName}`)
  }

  const trimmedNote = options?.note?.trim()
  if (trimmedNote) {
    lines.push(`*Nota de entrega:* ${trimmedNote}`)
  }

  lines.push('', '¿Me confirmas disponibilidad para coordinar la compra? ¡Gracias!')
  return lines.join('\n')
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = sanitizePhone(phone)
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}

/**
 * Abre el chat directo de WhatsApp completamente limpio (sin mensaje de texto),
 * ideal para pegar o adjuntar únicamente las tarjetas visuales PNG.
 */
export function buildWhatsAppDirectChatUrl(phone: string = resolveStoreWhatsAppPhone()): string {
  const digits = sanitizePhone(phone)
  return `https://wa.me/${digits}`
}

/**
 * Construye el enlace directo al chat de WhatsApp Business enviando ÚNICAMENTE
 * la URL visual Open Graph (/p/... o /pedido?items=...) sin bloques largos de texto.
 * Al abrir WhatsApp, redirige directo a tu número y muestra la tarjeta visual del pedido.
 */
export function buildCardOnlyWhatsAppUrl(
  items: CartItem[],
  options?: { customerName?: string; baseUrl?: string; phone?: string },
): string {
  const targetPhone = options?.phone ?? resolveStoreWhatsAppPhone()
  if (items.length === 0) {
    return buildWhatsAppDirectChatUrl(targetPhone)
  }

  const shareUrl = buildOrderShareUrl(items, { customerName: options?.customerName }, options?.baseUrl)
  if (shareUrl) {
    return buildWhatsAppUrl(targetPhone, shareUrl)
  }

  // Respaldo compacto solo si se prueba en localhost sin siteUrl configurado
  const compactItems = items.map((entry) => `${entry.quantity}x ${entry.product.title}`).join(', ')
  return buildWhatsAppUrl(targetPhone, compactItems)
}
