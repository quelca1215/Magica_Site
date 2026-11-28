// @vitest-environment node
import { describe, expect, it } from 'vitest'
// @ts-expect-error Vercel serverless JS module tested directly
import shareHandler from '../../../api/share.js'

function createMockRes() {
  const headers: Record<string, string> = {}
  let statusCode = 200
  let body = ''

  return {
    get statusCode() {
      return statusCode
    },
    get headers() {
      return headers
    },
    get body() {
      return body
    },
    setHeader(name: string, value: string) {
      headers[name.toLowerCase()] = value
    },
    status(code: number) {
      statusCode = code
      return this
    },
    send(payload: string) {
      body = payload
      return this
    },
    end() {
      return this
    },
  }
}

describe('Vercel Open Graph share endpoint (api/share.js)', () => {
  it('returns Open Graph product card HTML with absolute image URL for WhatsApp crawler', async () => {
    const req = {
      url: '/api/share?type=product&id=vela-peonia-rosa&qty=2',
      query: { type: 'product', id: 'vela-peonia-rosa', qty: '2' },
      headers: {
        'user-agent': 'WhatsApp/2.24.10 A',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'magica-site.vercel.app',
      },
    }
    const res = createMockRes()

    await shareHandler(req, res)

    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('text/html')
    expect(res.headers['vary']).toBe('User-Agent')
    expect(res.body).toContain('property="og:type" content="product"')
    expect(res.body).toContain('Vela Escultural Peonía')
    expect(res.body).toContain(
      'property="og:image" content="https://magica-site.vercel.app/images/products/vela-peonia.jpg"',
    )
    expect(res.body).toContain('(2x')
  })

  it('returns Open Graph order summary HTML for multi-item cart links', async () => {
    const req = {
      url: '/api/share?type=order&items=vela-peonia-rosa:2,collar-perla-aurora:1&cliente=Sofía',
      query: {
        type: 'order',
        items: 'vela-peonia-rosa:2,collar-perla-aurora:1',
        cliente: 'Sofía',
      },
      headers: {
        'user-agent': 'facebookexternalhit/1.1',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'magica-site.vercel.app',
      },
    }
    const res = createMockRes()

    await shareHandler(req, res)

    expect(res.statusCode).toBe(200)
    expect(res.body).toContain('Pedido MÁGICA · 3 artículos')
    expect(res.body).toContain('2x Vela Escultural Peonía')
    expect(res.body).toContain('1x Collar Perla Aurora')
    expect(res.body).toContain(
      'property="og:image" content="https://magica-site.vercel.app/images/products/vela-peonia.jpg"',
    )
  })

  it('redirects human visitors to the SPA product or order modal', async () => {
    const req = {
      url: '/api/share?type=product&id=vela-peonia-rosa',
      query: { type: 'product', id: 'vela-peonia-rosa' },
      headers: {
        'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'magica-site.vercel.app',
      },
    }
    const res = createMockRes()

    await shareHandler(req, res)

    expect(res.statusCode).toBe(302)
    expect(res.headers['location']).toBe('/?producto=vela-peonia-rosa')
    expect(res.headers['cache-control']).toBe('private, no-store')
  })
})
