import { PRODUCT_IMAGES_BUCKET, supabase } from '@/lib/supabase'

export function slugifyProductId(title: string): string {
  const clean = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)

  return clean || `producto-${Date.now()}`
}

/**
 * Redimensiona y comprime fotos grandes de celular (ej. 8 MB -> ~160 KB)
 * antes de subirlas a Supabase Storage para acelerar la tienda y ahorrar espacio.
 */
export async function compressProductImage(
  file: File,
  maxDimension: number = 1200,
  quality: number = 0.85,
): Promise<Blob> {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    return file
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      const { naturalWidth, naturalHeight } = img
      if (!naturalWidth || !naturalHeight) {
        resolve(file)
        return
      }

      const scale = Math.min(1, maxDimension / Math.max(naturalWidth, naturalHeight))
      const targetWidth = Math.max(1, Math.round(naturalWidth * scale))
      const targetHeight = Math.max(1, Math.round(naturalHeight * scale))

      const canvas = document.createElement('canvas')
      canvas.width = targetWidth
      canvas.height = targetHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(file)
        return
      }

      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, targetWidth, targetHeight)
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight)

      canvas.toBlob(
        (blob) => {
          resolve(blob ?? file)
        },
        'image/jpeg',
        quality,
      )
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(file)
    }

    img.src = objectUrl
  })
}

export async function uploadProductImage(file: File, productSlug: string): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase no está configurado todavía.')
  }

  const compressedBlob = await compressProductImage(file)
  const safeSlug = slugifyProductId(productSlug)
  const filePath = `products/${safeSlug}-${Date.now()}.jpg`

  const { error: uploadError } = await supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .upload(filePath, compressedBlob, {
      contentType: 'image/jpeg',
      cacheControl: '31536000',
      upsert: false,
    })

  if (uploadError) {
    throw new Error(`No se pudo subir la imagen: ${uploadError.message}`)
  }

  const { data } = supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(filePath)
  if (!data?.publicUrl) {
    throw new Error('No se pudo obtener la URL pública de la imagen subida.')
  }

  return data.publicUrl
}
