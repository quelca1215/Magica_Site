import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  PRODUCT_CATEGORIES as STATIC_CATEGORIES,
  PRODUCT_SUBCATEGORIES as STATIC_SUBCATEGORIES,
  PRODUCTS as STATIC_PRODUCTS,
} from '@/data/products'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import {
  slugifyColorName,
  type CategoryDefinition,
  type Product,
  type ProductOfferInput,
  type ProductVariant,
  type ProductVariantInput,
  type SubcategoryDefinition,
} from '@/types/catalog'
import { slugifyProductId } from '@/utils/imageUpload'

interface CategoryRow {
  id: string
  slug: string
  name: string
  description: string | null
  sort_order: number
  active: boolean
}

interface SubcategoryRow {
  id: string
  category_id: string
  slug: string
  name: string
  description: string | null
  sort_order: number
  active: boolean
}

interface RawVariantJson {
  id?: string
  color_name?: string
  color_slug?: string
  color_hex?: string
  image_url?: string
  stock_quantity?: number
  position?: number
}

interface CatalogProductViewRow {
  id: string
  category_id: string
  category_slug: string
  category_name: string
  subcategory_id: string | null
  subcategory_slug: string | null
  subcategory_name: string | null
  title: string
  short_description: string
  full_description: string | null
  price: number | string
  stock_quantity: number
  image: string
  images?: string[] | null
  variants?: RawVariantJson[] | null
  badge: string | null
  featured: boolean
  active: boolean
  whatsapp_catalog_url: string | null
  is_on_sale: boolean
  offer_price: number | string | null
  offer_label: string | null
  discount_percent: number | null
}

function mapCategoryRow(row: CategoryRow): CategoryDefinition {
  return {
    id: row.id,
    slug: row.slug,
    label: row.name,
    description: row.description ?? '',
    sortOrder: row.sort_order ?? 0,
    active: row.active !== false,
  }
}

function mapSubcategoryRow(row: SubcategoryRow): SubcategoryDefinition {
  return {
    id: row.id,
    categoryId: row.category_id,
    slug: row.slug,
    label: row.name,
    description: row.description ?? '',
    sortOrder: row.sort_order ?? 0,
    active: row.active !== false,
  }
}

function mapViewRowToProduct(row: CatalogProductViewRow): Product {
  const regularPrice = Number(row.price) || 0
  const parsedOffer = row.offer_price !== null ? Number(row.offer_price) : null
  const isOnSale = Boolean(
    row.is_on_sale && parsedOffer !== null && Number.isFinite(parsedOffer) && parsedOffer < regularPrice,
  )

  const parsedImages = Array.isArray(row.images)
    ? row.images.map((url) => String(url || '').trim()).filter(Boolean)
    : []
  const gallery = parsedImages.length > 0 ? parsedImages : [row.image]

  const parsedVariants: ProductVariant[] = Array.isArray(row.variants)
    ? row.variants
        .filter((v): v is RawVariantJson => Boolean(v && typeof v === 'object' && v.color_name))
        .map((v, index) => ({
          id: String(v.id || `${row.id}-${v.color_slug || index}`),
          colorName: String(v.color_name || '').trim(),
          colorSlug: String(v.color_slug || slugifyColorName(String(v.color_name || ''))).trim(),
          colorHex: String(v.color_hex || '#542883').trim(),
          imageUrl: String(v.image_url || '').trim() || gallery[0] || row.image,
          stockQuantity: Math.max(0, Math.floor(Number(v.stock_quantity) || 0)),
          position: typeof v.position === 'number' ? v.position : index,
        }))
    : []

  const totalStock =
    parsedVariants.length > 0
      ? parsedVariants.reduce((sum, v) => sum + v.stockQuantity, 0)
      : Math.max(0, Number(row.stock_quantity) || 0)

  return {
    id: row.id,
    title: row.title,
    type: row.category_id,
    categoryId: row.category_id,
    categoryName: row.category_name,
    subcategoryId: row.subcategory_id,
    subcategorySlug: row.subcategory_slug,
    subcategoryName: row.subcategory_name,
    shortDescription: row.short_description,
    fullDescription: row.full_description || row.short_description,
    price: regularPrice,
    offerPrice: isOnSale ? parsedOffer : null,
    isOnSale,
    offerLabel: isOnSale ? row.offer_label || 'Oferta' : null,
    discountPercent: isOnSale ? row.discount_percent : null,
    stockQuantity: totalStock,
    image: gallery[0] ?? row.image,
    images: gallery,
    variants: parsedVariants.length > 0 ? parsedVariants : undefined,
    badge: row.badge || undefined,
    featured: Boolean(row.featured),
    active: row.active !== false,
    whatsappCatalogUrl: row.whatsapp_catalog_url || '',
  }
}

export const useCatalogStore = defineStore('catalog', () => {
  const categories = ref<CategoryDefinition[]>(isSupabaseConfigured ? [] : [...STATIC_CATEGORIES])
  const subcategories = ref<SubcategoryDefinition[]>(
    isSupabaseConfigured ? [] : [...STATIC_SUBCATEGORIES],
  )
  const products = ref<Product[]>(isSupabaseConfigured ? [] : [...STATIC_PRODUCTS])

  const adminCategories = ref<CategoryDefinition[]>([])
  const adminSubcategories = ref<SubcategoryDefinition[]>([])
  const adminProducts = ref<Product[]>([])

  const isLoading = ref(false)
  const isAdminLoading = ref(false)
  const hasFetchedPublic = ref(false)
  const source = ref<'static' | 'supabase'>(isSupabaseConfigured ? 'supabase' : 'static')
  const errorMessage = ref<string | null>(null)

  const productMap = computed<Record<string, Product>>(() =>
    Object.fromEntries(products.value.map((product) => [product.id, product])),
  )

  const categoryMap = computed<Record<string, CategoryDefinition>>(() =>
    Object.fromEntries(categories.value.map((category) => [category.id, category])),
  )

  const hasAnyOffers = computed(() => products.value.some((product) => product.isOnSale))

  function getSubcategoriesForCategory(categoryId: string): SubcategoryDefinition[] {
    return subcategories.value.filter((sub) => sub.categoryId === categoryId)
  }

  function getAdminSubcategoriesForCategory(categoryId: string): SubcategoryDefinition[] {
    return adminSubcategories.value.filter((sub) => sub.categoryId === categoryId)
  }

  async function fetchPublicProducts(force: boolean = false) {
    if (!isSupabaseConfigured || !supabase) {
      categories.value = [...STATIC_CATEGORIES]
      subcategories.value = [...STATIC_SUBCATEGORIES]
      products.value = [...STATIC_PRODUCTS]
      source.value = 'static'
      return
    }

    if (hasFetchedPublic.value && !force) return

    isLoading.value = true
    errorMessage.value = null

    try {
      const [catRes, subRes, prodRes] = await Promise.all([
        supabase
          .from('categories')
          .select('*')
          .eq('active', true)
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase
          .from('subcategories')
          .select('*')
          .eq('active', true)
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase
          .from('v_catalog_products')
          .select('*')
          .eq('active', true)
          .order('featured', { ascending: false })
          .order('created_at', { ascending: false }),
      ])

      if (catRes.error) throw catRes.error
      if (subRes.error) throw subRes.error
      if (prodRes.error) throw prodRes.error

      categories.value = ((catRes.data as CategoryRow[] | null) ?? []).map(mapCategoryRow)
      subcategories.value = ((subRes.data as SubcategoryRow[] | null) ?? []).map(mapSubcategoryRow)
      products.value = ((prodRes.data as CatalogProductViewRow[] | null) ?? []).map(
        mapViewRowToProduct,
      )
      source.value = 'supabase'
      hasFetchedPublic.value = true
    } catch (error) {
      errorMessage.value =
        error instanceof Error ? error.message : 'No se pudo cargar el catálogo desde Supabase.'
    } finally {
      isLoading.value = false
    }
  }

  async function fetchAdminProducts() {
    if (!supabase) {
      adminCategories.value = []
      adminSubcategories.value = []
      adminProducts.value = []
      return
    }

    isAdminLoading.value = true
    errorMessage.value = null

    try {
      const [catRes, subRes, prodRes] = await Promise.all([
        supabase
          .from('categories')
          .select('*')
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase
          .from('subcategories')
          .select('*')
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        supabase
          .from('v_catalog_products')
          .select('*')
          .order('featured', { ascending: false })
          .order('created_at', { ascending: false }),
      ])

      if (catRes.error) throw catRes.error
      if (subRes.error) throw subRes.error
      if (prodRes.error) throw prodRes.error

      adminCategories.value = ((catRes.data as CategoryRow[] | null) ?? []).map(mapCategoryRow)
      adminSubcategories.value = ((subRes.data as SubcategoryRow[] | null) ?? []).map(
        mapSubcategoryRow,
      )
      adminProducts.value = ((prodRes.data as CatalogProductViewRow[] | null) ?? []).map(
        mapViewRowToProduct,
      )
    } catch (error) {
      errorMessage.value =
        error instanceof Error ? error.message : 'No se pudo consultar el inventario en Supabase.'
    } finally {
      isAdminLoading.value = false
    }
  }

  async function saveCategory(input: {
    id?: string
    name: string
    description?: string
    sortOrder?: number
    active?: boolean
  }) {
    if (!supabase) throw new Error('Supabase no está configurado.')

    const name = input.name.trim()
    const slug = slugifyProductId(name)
    const payload = {
      name,
      slug,
      description: input.description?.trim() ?? '',
      sort_order: input.sortOrder ?? adminCategories.value.length,
      active: input.active !== false,
    }

    const query = input.id
      ? supabase.from('categories').update(payload).eq('id', input.id).select().single()
      : supabase.from('categories').insert(payload).select().single()

    const { data, error } = await query
    if (error) throw error

    await Promise.all([fetchAdminProducts(), fetchPublicProducts(true)])
    return mapCategoryRow(data as CategoryRow)
  }

  async function deleteCategory(categoryId: string) {
    if (!supabase) throw new Error('Supabase no está configurado.')

    const { error } = await supabase.from('categories').delete().eq('id', categoryId)
    if (error) {
      if (error.code === '23503') {
        throw new Error(
          'No puedes eliminar una categoría que todavía tiene productos asignados. Mueve o elimina sus productos primero.',
        )
      }
      throw error
    }

    await Promise.all([fetchAdminProducts(), fetchPublicProducts(true)])
  }

  async function saveSubcategory(input: {
    id?: string
    categoryId: string
    name: string
    description?: string
    sortOrder?: number
    active?: boolean
  }) {
    if (!supabase) throw new Error('Supabase no está configurado.')

    const name = input.name.trim()
    const slug = slugifyProductId(name)
    const payload = {
      category_id: input.categoryId,
      name,
      slug,
      description: input.description?.trim() ?? '',
      sort_order: input.sortOrder ?? 0,
      active: input.active !== false,
    }

    const query = input.id
      ? supabase.from('subcategories').update(payload).eq('id', input.id).select().single()
      : supabase.from('subcategories').insert(payload).select().single()

    const { data, error } = await query
    if (error) throw error

    await Promise.all([fetchAdminProducts(), fetchPublicProducts(true)])
    return mapSubcategoryRow(data as SubcategoryRow)
  }

  async function deleteSubcategory(subcategoryId: string) {
    if (!supabase) throw new Error('Supabase no está configurado.')

    const { error } = await supabase.from('subcategories').delete().eq('id', subcategoryId)
    if (error) throw error

    await Promise.all([fetchAdminProducts(), fetchPublicProducts(true)])
  }

  async function saveProduct(
    product: Product,
    offer?: ProductOfferInput,
    variants?: ProductVariantInput[],
  ) {
    if (!supabase) throw new Error('Supabase no está configurado.')

    const categoryId = product.categoryId || product.type
    const gallery = Array.isArray(product.images)
      ? product.images.map((url) => url.trim()).filter(Boolean)
      : []
    const cleanedVariants = Array.isArray(variants)
      ? variants
          .map((v) => ({
            colorName: v.colorName.trim(),
            colorHex: v.colorHex?.trim() || '#542883',
            imageUrl: v.imageUrl?.trim() || '',
            stockQuantity: Math.max(0, Math.floor(Number(v.stockQuantity) || 0)),
          }))
          .filter((v) => v.colorName.length > 0)
      : []

    const primaryImage = gallery[0] || product.image.trim() || cleanedVariants[0]?.imageUrl || ''
    const normalizedGallery = gallery.length > 0 ? gallery : primaryImage ? [primaryImage] : []
    const computedStock =
      cleanedVariants.length > 0
        ? cleanedVariants.reduce((sum, v) => sum + v.stockQuantity, 0)
        : Math.max(0, Math.floor(Number(product.stockQuantity) || 0))

    const row = {
      id: product.id,
      category_id: categoryId,
      subcategory_id: product.subcategoryId || null,
      title: product.title.trim(),
      short_description: product.shortDescription.trim(),
      full_description: (product.fullDescription || product.shortDescription).trim(),
      price: Number(product.price) || 0,
      stock_quantity: computedStock,
      image: primaryImage,
      badge: product.badge?.trim() || null,
      featured: Boolean(product.featured),
      active: product.active !== false,
      whatsapp_catalog_url: product.whatsappCatalogUrl?.trim() || '',
    }

    const { error: productError } = await supabase
      .from('products')
      .upsert(row, { onConflict: 'id' })

    if (productError) throw productError

    // Sincronizar tabla 3FN product_images (hasta 3+ fotos ordenadas)
    const { error: clearImgError } = await supabase
      .from('product_images')
      .delete()
      .eq('product_id', product.id)

    if (clearImgError && clearImgError.code !== '42P01') {
      throw clearImgError
    }

    if (!clearImgError && normalizedGallery.length > 0) {
      const imageRows = normalizedGallery.map((imageUrl, position) => ({
        product_id: product.id,
        image_url: imageUrl,
        position,
      }))
      const { error: insertImgError } = await supabase.from('product_images').insert(imageRows)
      if (insertImgError) throw insertImgError
    }

    // Sincronizar tabla 3FN product_variants (colores opcionales)
    if (variants !== undefined) {
      const { error: clearVarError } = await supabase
        .from('product_variants')
        .delete()
        .eq('product_id', product.id)

      if (clearVarError && clearVarError.code !== '42P01') {
        throw clearVarError
      }

      if (!clearVarError && cleanedVariants.length > 0) {
        const usedSlugs = new Set<string>()
        const variantRows = cleanedVariants.map((v, position) => {
          const baseSlug = slugifyColorName(v.colorName)
          let slug = baseSlug
          let suffix = 2
          while (usedSlugs.has(slug)) {
            slug = `${baseSlug}-${suffix}`
            suffix += 1
          }
          usedSlugs.add(slug)

          return {
            product_id: product.id,
            color_name: v.colorName,
            color_slug: slug,
            color_hex: v.colorHex,
            image_url: v.imageUrl || primaryImage,
            stock_quantity: v.stockQuantity,
            position,
            active: true,
          }
        })

        const { error: insertVarError } = await supabase
          .from('product_variants')
          .insert(variantRows)
        if (insertVarError) throw insertVarError
      }
    }

    if (offer) {
      if (offer.enabled && typeof offer.offerPrice === 'number' && Number.isFinite(offer.offerPrice)) {
        const { error: offerError } = await supabase.from('product_offers').upsert(
          {
            product_id: product.id,
            offer_price: offer.offerPrice,
            label: offer.label?.trim() || 'Oferta',
            starts_at: offer.startsAt || null,
            ends_at: offer.endsAt || null,
            active: true,
          },
          { onConflict: 'product_id' },
        )
        if (offerError) throw offerError
      } else {
        const { error: delOfferError } = await supabase
          .from('product_offers')
          .delete()
          .eq('product_id', product.id)
        if (delOfferError) throw delOfferError
      }
    }

    await Promise.all([fetchAdminProducts(), fetchPublicProducts(true)])
  }

  async function updateProductStock(productId: string, stockQuantity: number) {
    if (!supabase) throw new Error('Supabase no está configurado.')
    const safeStock = Math.max(0, Math.floor(stockQuantity))

    const { error } = await supabase
      .from('products')
      .update({ stock_quantity: safeStock })
      .eq('id', productId)

    if (error) throw error
    await Promise.all([fetchAdminProducts(), fetchPublicProducts(true)])
  }

  async function updateVariantStock(variantId: string, productId: string, stockQuantity: number) {
    if (!supabase) throw new Error('Supabase no está configurado.')
    const safeStock = Math.max(0, Math.floor(stockQuantity))

    const { error } = await supabase
      .from('product_variants')
      .update({ stock_quantity: safeStock })
      .eq('id', variantId)

    if (error) throw error

    const { data: siblings } = await supabase
      .from('product_variants')
      .select('stock_quantity')
      .eq('product_id', productId)
      .eq('active', true)

    if (Array.isArray(siblings)) {
      const total = siblings.reduce(
        (sum, row) => sum + Math.max(0, Number((row as { stock_quantity?: number }).stock_quantity) || 0),
        0,
      )
      await supabase.from('products').update({ stock_quantity: total }).eq('id', productId)
    }

    await Promise.all([fetchAdminProducts(), fetchPublicProducts(true)])
  }

  async function toggleProductActive(product: Product) {
    if (!supabase) throw new Error('Supabase no está configurado.')
    const { error } = await supabase
      .from('products')
      .update({ active: product.active === false })
      .eq('id', product.id)
    if (error) throw error
    await Promise.all([fetchAdminProducts(), fetchPublicProducts(true)])
  }

  async function deleteProduct(productId: string) {
    if (!supabase) throw new Error('Supabase no está configurado.')
    const { error } = await supabase.from('products').delete().eq('id', productId)
    if (error) throw error
    await Promise.all([fetchAdminProducts(), fetchPublicProducts(true)])
  }

  return {
    categories,
    subcategories,
    products,
    adminCategories,
    adminSubcategories,
    adminProducts,
    productMap,
    categoryMap,
    hasAnyOffers,
    isLoading,
    isAdminLoading,
    source,
    errorMessage,
    getSubcategoriesForCategory,
    getAdminSubcategoriesForCategory,
    fetchPublicProducts,
    fetchAdminProducts,
    saveCategory,
    deleteCategory,
    saveSubcategory,
    deleteSubcategory,
    saveProduct,
    updateProductStock,
    updateVariantStock,
    toggleProductActive,
    deleteProduct,
  }
})
