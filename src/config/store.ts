import magicaLogo from '@/assets/images/magica_logo.png'

/**
 * Configuración centralizada de la tienda.
 * Modifica estos valores para personalizar tu marca, número de WhatsApp Business y moneda.
 */
export const storeConfig = {
  brandName: 'MÁGICA',
  logoMonogram: 'X',
  /**
   * Ruta o importación del archivo de logo de la marca.
   * Si queda vacío (''), se mostrará el monograma X SVG por defecto.
   */
  logoImageUrl: magicaLogo,
  tagline: 'Accesorios a tu alcance',
  /**
   * Código de país de WhatsApp (sin '+'). Bolivia = '591'.
   * Se añade automáticamente si `whatsappPhone` no lo incluye.
   */
  whatsappCountryCode: '591',
  /**
   * Número de celular de WhatsApp Business (puedes escribirlo con o sin código de país).
   * Ejemplo Bolivia: '59175224335' o '75224335'.
   */
  whatsappPhone: '57184345',
  /**
   * Enlace directo a tu catálogo completo de WhatsApp Business.
   * Si se deja vacío (''), se construye automáticamente como https://wa.me/c/<codigo><numero>.
   */
  whatsappBusinessCatalogUrl: '',
  /**
   * Dominio público de tu sitio en Vercel (opcional, ej: 'https://magica-site.vercel.app').
   * Si se deja vacío (''), se detecta automáticamente desde window.location.origin en producción.
   */
  siteUrl: 'https://magica-site.vercel.app',
  currency: 'BOB',
  currencySymbol: 'Bs.',
  locale: 'es-US',
} as const
