import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function loadCatalog() {
  try {
    const currentDir = dirname(fileURLToPath(import.meta.url))
    return JSON.parse(readFileSync(resolve(currentDir, '../src/data/catalog.json'), 'utf8'))
  } catch {
    return JSON.parse(readFileSync(resolve(process.cwd(), 'src/data/catalog.json'), 'utf8'))
  }
}

const catalog = loadCatalog()

const BRAND_NAME = 'MÁGICA'
const BRAND_TAGLINE = 'Diseño minimalista, detalles con esencia.'
const CURRENCY = 'BOB'
const CURRENCY_SYMBOL = 'Bs.'
const LOCALE = 'es-US'

const CATEGORY_MAP = Object.fromEntries(
  (catalog.categories || []).map((cat) => [cat.id, cat]),
)
const STATIC_PRODUCT_MAP = Object.fromEntries(
  (catalog.products || []).map((product) => [product.id, product]),
)

function normalizeSupabaseOrigin(raw) {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return ''
  try {
    return new URL(trimmed).origin
  } catch {
    return trimmed.replace(/\/+(rest|auth|storage)\/v1.*$/i, '').replace(/\/+$/, '')
  }
}

async function loadLiveProductMap() {
  const supabaseUrl = normalizeSupabaseOrigin(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
  )
  const supabaseKey = String(
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '',
  ).trim()

  if (!supabaseUrl || !supabaseKey || typeof fetch !== 'function') {
    return STATIC_PRODUCT_MAP
  }

  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 2500)
    const response = await fetch(
      `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/v_catalog_products?select=id,title,category_slug,category_name,subcategory_name,short_description,price,effective_price,is_on_sale,offer_label,discount_percent,image,variants,active&active=eq.true`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        signal: controller.signal,
      },
    )
    clearTimeout(timeoutId)

    if (!response.ok) return STATIC_PRODUCT_MAP
    const rows = await response.json()
    if (!Array.isArray(rows) || rows.length === 0) return STATIC_PRODUCT_MAP

    const merged = { ...STATIC_PRODUCT_MAP }
    for (const row of rows) {
      if (!row?.id) continue
      const effectivePrice = Number(row.effective_price ?? row.price) || 0
      merged[row.id] = {
        id: row.id,
        title: row.title,
        type: row.category_slug || 'catalogo',
        categoryName: row.category_name || '',
        subcategoryName: row.subcategory_name || '',
        shortDescription: row.short_description || '',
        price: effectivePrice,
        isOnSale: Boolean(row.is_on_sale),
        discountPercent: row.discount_percent ?? null,
        image: row.image,
        variants: Array.isArray(row.variants) ? row.variants : [],
      }
    }
    return merged
  } catch {
    return STATIC_PRODUCT_MAP
  }
}

const CRAWLER_UA_PATTERN =
  /whatsapp|facebookexternalhit|facebot|twitterbot|telegrambot|discordbot|slackbot|linkedinbot|pinterest|skypeuripreview|vkshare|embedly|quora link preview|applebot|googlebot|bingbot|crawler|spider|preview/i

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatPrice(amount) {
  const formattedNumber = new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount)
  return `${CURRENCY_SYMBOL} ${formattedNumber}`
}

function getQueryParam(req, name) {
  if (req.query && req.query[name] !== undefined) {
    const val = req.query[name]
    return Array.isArray(val) ? String(val[0] ?? '') : String(val)
  }
  try {
    const parsed = new URL(req.url || '/', 'https://localhost')
    return parsed.searchParams.get(name) || ''
  } catch {
    return ''
  }
}

function resolveOrigin(req) {
  const rawProto = req.headers?.['x-forwarded-proto'] || 'https'
  const proto = String(rawProto).split(',')[0].trim() || 'https'
  const rawHost = req.headers?.['x-forwarded-host'] || req.headers?.host || ''
  const host = String(rawHost).split(',')[0].trim()
  if (!host) return ''
  return `${proto}://${host}`
}

function toAbsoluteUrl(origin, pathOrUrl) {
  if (!pathOrUrl) return ''
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl
  if (!origin) return pathOrUrl
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`
  return `${origin.replace(/\/+$/, '')}${normalizedPath}`
}

function findVariant(product, colorSlug) {
  if (!colorSlug || !Array.isArray(product?.variants)) return null
  return product.variants.find((v) => v?.color_slug === colorSlug) || null
}

function parseOrderItems(raw, productMap) {
  if (!raw) return []
  const result = []
  for (const segment of raw.split(',')) {
    const [rawKey, rawQty] = segment.split(':')
    const [rawId, rawColorSlug] = (rawKey || '').split('~')
    const id = (rawId || '').trim()
    const colorSlug = (rawColorSlug || '').trim()
    const product = productMap[id]
    if (!product) continue
    const qty = Math.max(1, Math.min(99, Math.floor(Number(rawQty) || 1)))
    const variant = findVariant(product, colorSlug)
    result.push({ product, quantity: qty, variant })
  }
  return result
}

export function buildOgHtml({
  title,
  description,
  image,
  imageAlt,
  url,
  type = 'website',
  priceAmount,
  redirectUrl,
}) {
  const safeTitle = escapeHtml(title)
  const safeDesc = escapeHtml(description)
  const safeImage = escapeHtml(image)
  const safeImageAlt = escapeHtml(imageAlt || title)
  const safeUrl = escapeHtml(url)
  const safeRedirect = escapeHtml(redirectUrl)
  const imageMime = /\.png(\?|$)/i.test(image) ? 'image/png' : 'image/jpeg'

  const priceMeta =
    typeof priceAmount === 'number' && Number.isFinite(priceAmount)
      ? `
    <meta property="product:price:amount" content="${escapeHtml(priceAmount)}" />
    <meta property="product:price:currency" content="${escapeHtml(CURRENCY)}" />`
      : ''

  return `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
    <meta property="og:site_name" content="${escapeHtml(BRAND_NAME)}" />
    <meta property="og:locale" content="es_ES" />
    <meta property="og:type" content="${escapeHtml(type)}" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDesc}" />
    <meta property="og:url" content="${safeUrl}" />
    <meta property="og:image" content="${safeImage}" />
    <meta property="og:image:secure_url" content="${safeImage}" />
    <meta property="og:image:type" content="${imageMime}" />
    <meta property="og:image:width" content="1080" />
    <meta property="og:image:height" content="1080" />
    <meta property="og:image:alt" content="${safeImageAlt}" />${priceMeta}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDesc}" />
    <meta name="twitter:image" content="${safeImage}" />
    <link rel="canonical" href="${safeUrl}" />
  </head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#FFF4E6;color:#542883;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <main style="max-width:440px;background:#fff;padding:24px;border-radius:20px;box-shadow:0 12px 32px rgba(84,40,131,.12);">
      <img src="${safeImage}" alt="${safeImageAlt}" style="width:100%;max-height:320px;object-fit:cover;border-radius:14px;margin-bottom:16px;" />
      <h1 style="font-size:1.25rem;margin:0 0 8px;">${safeTitle}</h1>
      <p style="font-size:.95rem;margin:0 0 16px;opacity:.85;">${safeDesc}</p>
      <a href="${safeRedirect}" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#542883;color:#fff;text-decoration:none;font-weight:600;">Ver en catálogo ${escapeHtml(BRAND_NAME)}</a>
    </main>
  </body>
</html>`
}

export default async function handler(req, res) {
  const origin = resolveOrigin(req)
  const type = getQueryParam(req, 'type') || 'product'
  const userAgent = String(req.headers?.['user-agent'] || '')
  const isCrawler = CRAWLER_UA_PATTERN.test(userAgent)
  const productMap = isCrawler ? await loadLiveProductMap() : STATIC_PRODUCT_MAP

  const defaultImage = toAbsoluteUrl(
    origin,
    catalog.products?.[0]?.image || '/images/products/set-esencia.jpg',
  )

  let meta = {
    title: `${BRAND_NAME} · Catálogo Digital`,
    description: BRAND_TAGLINE,
    image: defaultImage,
    imageAlt: BRAND_NAME,
    url: origin || '/',
    type: 'website',
    priceAmount: undefined,
    redirectUrl: '/',
  }

  if (type === 'product') {
    const id = getQueryParam(req, 'id').trim()
    const qty = Math.max(1, Math.min(99, Math.floor(Number(getQueryParam(req, 'qty')) || 1)))
    const colorSlug = getQueryParam(req, 'color').trim()
    const customerName = getQueryParam(req, 'cliente').trim()
    const product = productMap[id]
    const variant = findVariant(product, colorSlug)
    const colorSuffix = colorSlug ? `&color=${encodeURIComponent(colorSlug)}` : ''
    const clienteSuffix = customerName ? `&cliente=${encodeURIComponent(customerName)}` : ''

    if (product) {
      const catName = product.categoryName || CATEGORY_MAP[product.type]?.label || 'Catálogo'
      const categoryLabel = product.subcategoryName
        ? `${catName} · ${product.subcategoryName}`
        : catName
      const total = product.price * qty
      const offerSuffix = product.isOnSale
        ? product.discountPercent
          ? ` (-${product.discountPercent}% OFERTA)`
          : ' (OFERTA)'
        : ''
      const colorNameSuffix = variant?.color_name ? ` (${variant.color_name})` : ''
      const qtySuffix = qty > 1 ? ` (${qty}x · Total ${formatPrice(total)})` : ''
      const shareParams = new URLSearchParams()
      if (qty > 1) shareParams.set('qty', String(qty))
      if (colorSlug) shareParams.set('color', colorSlug)
      const queryPart = shareParams.toString() ? `?${shareParams.toString()}` : ''

      meta = {
        title: `${product.title}${colorNameSuffix} · ${formatPrice(product.price)}${offerSuffix}${qtySuffix} | ${BRAND_NAME}`,
        description: `${categoryLabel} — ${product.shortDescription}`,
        image: toAbsoluteUrl(origin, variant?.image_url || product.image),
        imageAlt: `${product.title}${colorNameSuffix}`,
        url: toAbsoluteUrl(origin, `/p/${encodeURIComponent(product.id)}${queryPart}`),
        type: 'product',
        priceAmount: product.price,
        redirectUrl: `/?producto=${encodeURIComponent(product.id)}${qty > 1 ? `&qty=${qty}` : ''}${colorSuffix}${clienteSuffix}`,
      }
    } else if (!isCrawler && id) {
      meta.redirectUrl = `/?producto=${encodeURIComponent(id)}${qty > 1 ? `&qty=${qty}` : ''}${colorSuffix}${clienteSuffix}`
    }
  } else if (type === 'order') {
    const rawItems = getQueryParam(req, 'items').trim()
    const customerName = getQueryParam(req, 'cliente').trim()
    const parsedItems = parseOrderItems(rawItems, productMap)

    if (parsedItems.length > 0) {
      const totalQty = parsedItems.reduce((sum, entry) => sum + entry.quantity, 0)
      const totalAmount = parsedItems.reduce(
        (sum, entry) => sum + entry.product.price * entry.quantity,
        0,
      )
      const firstItem = parsedItems[0]
      const summaryParts = parsedItems.map((entry) => {
        const colorPart = entry.variant?.color_name ? ` (${entry.variant.color_name})` : ''
        return `${entry.quantity}x ${entry.product.title}${colorPart}`
      })
      const summaryText = summaryParts.join(' · ')
      const namePrefix = customerName ? `Cliente: ${customerName} — ` : ''

      const shareParams = new URLSearchParams({ items: rawItems })
      if (customerName) shareParams.set('cliente', customerName)

      const appParams = new URLSearchParams({ pedido: rawItems })
      if (customerName) appParams.set('cliente', customerName)

      meta = {
        title: `Pedido ${BRAND_NAME} · ${totalQty} ${totalQty === 1 ? 'artículo' : 'artículos'} (${formatPrice(totalAmount)})`,
        description: `${namePrefix}${summaryText}`,
        image: toAbsoluteUrl(origin, firstItem.variant?.image_url || firstItem.product.image),
        imageAlt: `Pedido ${BRAND_NAME}: ${firstItem.product.title}`,
        url: toAbsoluteUrl(origin, `/pedido?${shareParams.toString()}`),
        type: 'website',
        priceAmount: totalAmount,
        redirectUrl: `/?${appParams.toString()}`,
      }
    } else if (!isCrawler && rawItems) {
      const appParams = new URLSearchParams({ pedido: rawItems })
      if (customerName) appParams.set('cliente', customerName)
      meta.redirectUrl = `/?${appParams.toString()}`
    }
  }

  res.setHeader('Vary', 'User-Agent')

  if (!isCrawler) {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Location', meta.redirectUrl)
    res.status(302).end()
    return
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600')
  res.status(200).send(buildOgHtml(meta))
}
