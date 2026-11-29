<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import type { Session } from '@supabase/supabase-js'
import BrandLogo from '@/components/BrandLogo.vue'
import { useIntro } from '@/composables/useIntro'
import { storeConfig } from '@/config/store'
import { resolveCategoryLabel } from '@/data/products'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { useCatalogStore } from '@/stores/catalog'
import {
  getDiscountPercent,
  getEffectivePrice,
  getProductImages,
  slugifyColorName,
  type Product,
  type ProductVariant,
  type ProductVariantInput,
} from '@/types/catalog'
import { slugifyProductId, uploadProductImage } from '@/utils/imageUpload'
import { formatPrice, normalizeText } from '@/utils/whatsapp'

interface ImageSlotState {
  existingUrl: string
  file: File | null
  previewUrl: string | null
}

interface VariantRowState {
  id?: string
  colorName: string
  colorHex: string
  stockQuantity: number | string
  existingUrl: string
  file: File | null
  previewUrl: string | null
}

const MAX_IMAGE_SLOTS = 3
const COLOR_PRESETS = [
  { name: 'Negro', hex: '#1F1F1F' },
  { name: 'Blanco', hex: '#FFFFFF' },
  { name: 'Crema', hex: '#F3E5D0' },
  { name: 'Rosado', hex: '#F4A6BE' },
  { name: 'Lila', hex: '#C3B1E1' },
  { name: 'Morado', hex: '#542883' },
  { name: 'Rojo', hex: '#C93847' },
  { name: 'Celeste', hex: '#8EC5E8' },
  { name: 'Verde', hex: '#5E9B78' },
  { name: 'Café', hex: '#7D5438' },
  { name: 'Dorado', hex: '#D4A84E' },
  { name: 'Plateado', hex: '#B9C0C9' },
] as const

const router = useRouter()
const catalog = useCatalogStore()
const { completeIntro } = useIntro()

const session = ref<Session | null>(null)
const isAuthLoading = ref(true)

const activeTab = ref<'products' | 'categories'>('products')
const adminSearch = ref('')
const selectedAdminCategoryId = ref<string>('all')
const selectedAdminSubcategoryId = ref<string>('all')
const feedback = ref<{ type: 'success' | 'error'; text: string } | null>(null)

const deletingProductId = ref<string | null>(null)
const confirmingDeleteProductId = ref<string | null>(null)
const updatingStockId = ref<string | null>(null)
const updatingVariantId = ref<string | null>(null)

// Categorías y subcategorías
const newCategoryName = ref('')
const newCategoryDesc = ref('')
const isSavingCategory = ref(false)
const newSubcategoryByCat = reactive<Record<string, string>>({})
const savingSubForCatId = ref<string | null>(null)

// Modal de producto
const isFormOpen = ref(false)
const isEditing = ref(false)
const isSaving = ref(false)
const isUploadingImage = ref(false)

function createEmptySlots(): ImageSlotState[] {
  return Array.from({ length: MAX_IMAGE_SLOTS }, () => ({
    existingUrl: '',
    file: null,
    previewUrl: null,
  }))
}

function createEmptyVariantRow(presetIndex: number = 0): VariantRowState {
  const preset = COLOR_PRESETS[presetIndex % COLOR_PRESETS.length] ?? COLOR_PRESETS[0]
  return {
    colorName: '',
    colorHex: preset.hex,
    stockQuantity: 1,
    existingUrl: '',
    file: null,
    previewUrl: null,
  }
}

const imageSlots = ref<ImageSlotState[]>(createEmptySlots())
const hasColorVariants = ref(false)
const variantRows = ref<VariantRowState[]>([])

const totalVariantStock = computed(() =>
  variantRows.value.reduce(
    (sum, row) => sum + Math.max(0, Math.floor(Number(row.stockQuantity) || 0)),
    0,
  ),
)

watch(hasColorVariants, (enabled) => {
  if (enabled && variantRows.value.length === 0) {
    variantRows.value = [createEmptyVariantRow(0)]
  }
})

const form = reactive<{
  id: string
  title: string
  categoryId: string
  subcategoryId: string
  price: number | string
  stockQuantity: number | string
  isOnSale: boolean
  offerPrice: number | string
  offerLabel: string
  shortDescription: string
  fullDescription: string
  badge: string
  featured: boolean
  active: boolean
}>({
  id: '',
  title: '',
  categoryId: '',
  subcategoryId: '',
  price: '',
  stockQuantity: 1,
  isOnSale: false,
  offerPrice: '',
  offerLabel: 'Oferta',
  shortDescription: '',
  fullDescription: '',
  badge: '',
  featured: false,
  active: true,
})

let authUnsubscribe: (() => void) | undefined
let feedbackTimer: ReturnType<typeof setTimeout> | undefined

watch(
  () => form.categoryId,
  (nextCatId) => {
    const validSubs = catalog.getAdminSubcategoriesForCategory(nextCatId)
    if (!validSubs.some((sub) => sub.id === form.subcategoryId)) {
      form.subcategoryId = ''
    }
  },
)

const formSubcategories = computed(() =>
  form.categoryId ? catalog.getAdminSubcategoriesForCategory(form.categoryId) : [],
)

const liveDiscountPreview = computed(() => {
  const base = Number(form.price)
  const offer = Number(form.offerPrice)
  if (!form.isOnSale || !Number.isFinite(base) || !Number.isFinite(offer) || base <= 0) {
    return null
  }
  if (offer < 0 || offer >= base) return null
  return Math.round(((base - offer) / base) * 100)
})

watch(selectedAdminCategoryId, () => {
  selectedAdminSubcategoryId.value = 'all'
})

watch(
  () => catalog.adminCategories,
  (cats) => {
    if (
      selectedAdminCategoryId.value !== 'all' &&
      !cats.some((cat) => cat.id === selectedAdminCategoryId.value)
    ) {
      selectedAdminCategoryId.value = 'all'
      selectedAdminSubcategoryId.value = 'all'
    }
  },
)

const adminFilterSubcategories = computed(() =>
  selectedAdminCategoryId.value === 'all'
    ? []
    : catalog.getAdminSubcategoriesForCategory(selectedAdminCategoryId.value),
)

const hasActiveAdminFilters = computed(
  () =>
    selectedAdminCategoryId.value !== 'all' ||
    selectedAdminSubcategoryId.value !== 'all' ||
    adminSearch.value.trim().length > 0,
)

const filteredAdminProducts = computed(() => {
  const query = normalizeText(adminSearch.value)
  return catalog.adminProducts.filter((product) => {
    if (
      selectedAdminCategoryId.value !== 'all' &&
      (product.categoryId || product.type) !== selectedAdminCategoryId.value
    ) {
      return false
    }

    if (
      selectedAdminSubcategoryId.value !== 'all' &&
      product.subcategoryId !== selectedAdminSubcategoryId.value
    ) {
      return false
    }

    if (!query) return true
    const cat = resolveCategoryLabel(product, catalog.adminCategories)
    const sub = product.subcategoryName ?? ''
    return normalizeText(`${product.title} ${product.shortDescription} ${cat} ${sub}`).includes(
      query,
    )
  })
})

function countProductsInCategory(categoryId: string): number {
  return catalog.adminProducts.filter((p) => (p.categoryId || p.type) === categoryId).length
}

function countProductsInSubcategory(subcategoryId: string): number {
  return catalog.adminProducts.filter((p) => p.subcategoryId === subcategoryId).length
}

function resetAdminProductFilters() {
  selectedAdminCategoryId.value = 'all'
  selectedAdminSubcategoryId.value = 'all'
  adminSearch.value = ''
}

function showFeedback(type: 'success' | 'error', text: string) {
  feedback.value = { type, text }
  if (feedbackTimer) clearTimeout(feedbackTimer)
  feedbackTimer = setTimeout(() => {
    feedback.value = null
  }, 5500)
}

function revokeAllSlotPreviews() {
  if (typeof URL === 'undefined') return
  for (const slot of imageSlots.value) {
    if (slot.previewUrl) {
      URL.revokeObjectURL(slot.previewUrl)
    }
  }
  for (const variant of variantRows.value) {
    if (variant.previewUrl) {
      URL.revokeObjectURL(variant.previewUrl)
    }
  }
}

function getSlotDisplayUrl(slot: { existingUrl: string; previewUrl: string | null }): string {
  return slot.previewUrl || slot.existingUrl
}

function addVariantRow() {
  variantRows.value.push(createEmptyVariantRow(variantRows.value.length))
}

function removeVariantRow(index: number) {
  const row = variantRows.value[index]
  if (row?.previewUrl && typeof URL !== 'undefined') {
    URL.revokeObjectURL(row.previewUrl)
  }
  variantRows.value.splice(index, 1)
}

function applyPresetColor(index: number, preset: { name: string; hex: string }) {
  const row = variantRows.value[index]
  if (!row) return
  row.colorHex = preset.hex
  if (!row.colorName.trim()) {
    row.colorName = preset.name
  }
}

function onVariantFileSelected(index: number, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const row = variantRows.value[index]
  if (!file || !row) return

  if (row.previewUrl && typeof URL !== 'undefined') {
    URL.revokeObjectURL(row.previewUrl)
  }
  row.file = file
  row.previewUrl = typeof URL !== 'undefined' ? URL.createObjectURL(file) : null
  input.value = ''
}

function clearVariantPhoto(index: number) {
  const row = variantRows.value[index]
  if (!row) return
  if (row.previewUrl && typeof URL !== 'undefined') {
    URL.revokeObjectURL(row.previewUrl)
  }
  row.existingUrl = ''
  row.file = null
  row.previewUrl = null
}

function onSlotFileSelected(slotIndex: number, event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const slot = imageSlots.value[slotIndex]
  if (!file || !slot) return

  if (slot.previewUrl && typeof URL !== 'undefined') {
    URL.revokeObjectURL(slot.previewUrl)
  }

  slot.file = file
  slot.previewUrl = typeof URL !== 'undefined' ? URL.createObjectURL(file) : null
  input.value = ''
}

function clearImageSlot(slotIndex: number) {
  const slot = imageSlots.value[slotIndex]
  if (!slot) return
  if (slot.previewUrl && typeof URL !== 'undefined') {
    URL.revokeObjectURL(slot.previewUrl)
  }
  slot.existingUrl = ''
  slot.file = null
  slot.previewUrl = null
}

function openCreateModal() {
  if (catalog.adminCategories.length === 0) {
    activeTab.value = 'categories'
    showFeedback('error', 'Primero crea al menos una categoría (ej. Tenis, Ropa, Accesorios).')
    return
  }

  revokeAllSlotPreviews()
  imageSlots.value = createEmptySlots()
  hasColorVariants.value = false
  variantRows.value = []
  isEditing.value = false
  form.id = ''
  form.title = ''
  form.categoryId =
    selectedAdminCategoryId.value !== 'all'
      ? selectedAdminCategoryId.value
      : (catalog.adminCategories[0]?.id ?? '')
  form.subcategoryId =
    selectedAdminSubcategoryId.value !== 'all' ? selectedAdminSubcategoryId.value : ''
  form.price = ''
  form.stockQuantity = 1
  form.isOnSale = false
  form.offerPrice = ''
  form.offerLabel = 'Oferta'
  form.shortDescription = ''
  form.fullDescription = ''
  form.badge = ''
  form.featured = false
  form.active = true
  isFormOpen.value = true
}

function openEditModal(product: Product) {
  revokeAllSlotPreviews()
  const existingGallery =
    Array.isArray(product.images) && product.images.length > 0
      ? product.images
      : product.image
        ? [product.image]
        : []
  imageSlots.value = Array.from({ length: MAX_IMAGE_SLOTS }, (_, index) => ({
    existingUrl: existingGallery[index] ?? '',
    file: null,
    previewUrl: null,
  }))

  const existingVariants = product.variants ?? []
  hasColorVariants.value = existingVariants.length > 0
  variantRows.value = existingVariants.map((v) => ({
    id: v.id,
    colorName: v.colorName,
    colorHex: v.colorHex,
    stockQuantity: v.stockQuantity,
    existingUrl: v.imageUrl,
    file: null,
    previewUrl: null,
  }))

  isEditing.value = true
  form.id = product.id
  form.title = product.title
  form.categoryId = product.categoryId || product.type
  form.subcategoryId = product.subcategoryId ?? ''
  form.price = product.price
  form.stockQuantity = product.stockQuantity
  form.isOnSale = Boolean(product.isOnSale)
  form.offerPrice = product.offerPrice ?? ''
  form.offerLabel = product.offerLabel || 'Oferta'
  form.shortDescription = product.shortDescription
  form.fullDescription = product.fullDescription
  form.badge = product.badge ?? ''
  form.featured = Boolean(product.featured)
  form.active = product.active !== false
  isFormOpen.value = true
}

function closeFormModal() {
  revokeAllSlotPreviews()
  imageSlots.value = createEmptySlots()
  hasColorVariants.value = false
  variantRows.value = []
  isFormOpen.value = false
}

async function handleLogout() {
  if (!supabase) return
  await supabase.auth.signOut()
  session.value = null
  await router.replace('/login')
}

async function handleCreateCategory() {
  const name = newCategoryName.value.trim()
  if (!name || isSavingCategory.value) return

  isSavingCategory.value = true
  try {
    await catalog.saveCategory({
      name,
      description: newCategoryDesc.value.trim(),
    })
    newCategoryName.value = ''
    newCategoryDesc.value = ''
    showFeedback('success', `Categoría "${name}" creada.`)
  } catch (error) {
    showFeedback(
      'error',
      error instanceof Error ? error.message : 'No se pudo crear la categoría.',
    )
  } finally {
    isSavingCategory.value = false
  }
}

async function handleDeleteCategory(categoryId: string, name: string) {
  try {
    await catalog.deleteCategory(categoryId)
    showFeedback('success', `Categoría "${name}" eliminada.`)
  } catch (error) {
    showFeedback('error', error instanceof Error ? error.message : 'No se pudo eliminar.')
  }
}

async function handleCreateSubcategory(categoryId: string) {
  const name = (newSubcategoryByCat[categoryId] ?? '').trim()
  if (!name || savingSubForCatId.value) return

  savingSubForCatId.value = categoryId
  try {
    await catalog.saveSubcategory({ categoryId, name })
    newSubcategoryByCat[categoryId] = ''
    showFeedback('success', `Subcategoría "${name}" agregada.`)
  } catch (error) {
    showFeedback(
      'error',
      error instanceof Error ? error.message : 'No se pudo agregar la subcategoría.',
    )
  } finally {
    savingSubForCatId.value = null
  }
}

async function handleDeleteSubcategory(subcategoryId: string, name: string) {
  try {
    await catalog.deleteSubcategory(subcategoryId)
    showFeedback('success', `Subcategoría "${name}" eliminada.`)
  } catch (error) {
    showFeedback('error', error instanceof Error ? error.message : 'No se pudo eliminar.')
  }
}

async function handleSaveProduct() {
  if (isSaving.value) return

  const title = form.title.trim()
  const numericPrice = Number(form.price)
  const activeVariants = hasColorVariants.value
    ? variantRows.value.filter((row) => row.colorName.trim().length > 0)
    : []
  const numericStock = hasColorVariants.value
    ? activeVariants.reduce(
        (sum, row) => sum + Math.max(0, Math.floor(Number(row.stockQuantity) || 0)),
        0,
      )
    : Math.max(0, Math.floor(Number(form.stockQuantity) || 0))
  const numericOffer = form.isOnSale ? Number(form.offerPrice) : null
  const shortDesc = form.shortDescription.trim()
  const hasAnyImage =
    imageSlots.value.some((slot) => Boolean(slot.file || slot.existingUrl.trim())) ||
    activeVariants.some((row) => Boolean(row.file || row.existingUrl.trim()))

  if (!form.categoryId) {
    showFeedback('error', 'Selecciona una categoría.')
    return
  }
  if (!title) {
    showFeedback('error', 'Ingresa el nombre del producto.')
    return
  }
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    showFeedback('error', 'Ingresa un precio regular mayor a 0.')
    return
  }
  if (hasColorVariants.value && activeVariants.length === 0) {
    showFeedback('error', 'Agrega al menos un color con nombre o desactiva la opción de colores.')
    return
  }
  if (
    form.isOnSale &&
    (numericOffer === null ||
      !Number.isFinite(numericOffer) ||
      numericOffer < 0 ||
      numericOffer >= numericPrice)
  ) {
    showFeedback('error', 'El precio de oferta debe ser menor que el precio regular.')
    return
  }
  if (!shortDesc) {
    showFeedback('error', 'Ingresa una descripción breve del producto.')
    return
  }
  if (!hasAnyImage) {
    showFeedback('error', 'Sube al menos 1 foto del producto (o de un color).')
    return
  }

  isSaving.value = true
  try {
    const productId = isEditing.value
      ? form.id
      : (() => {
          const base = slugifyProductId(title)
          const exists = catalog.adminProducts.some((entry) => entry.id === base)
          return exists ? `${base}-${Date.now().toString().slice(-4)}` : base
        })()

    const hasPendingUploads =
      imageSlots.value.some((slot) => Boolean(slot.file)) ||
      activeVariants.some((row) => Boolean(row.file))
    if (hasPendingUploads) {
      isUploadingImage.value = true
    }

    let resolvedGallery: string[] = []
    let resolvedVariants: ProductVariantInput[] = []
    try {
      const [resolvedSlots, uploadedVariants] = await Promise.all([
        Promise.all(
          imageSlots.value.map(async (slot, idx) => {
            if (slot.file) {
              return uploadProductImage(slot.file, `${productId}-${idx + 1}`)
            }
            return slot.existingUrl.trim()
          }),
        ),
        Promise.all(
          activeVariants.map(async (row, idx) => {
            const colorSlug = slugifyColorName(row.colorName)
            const imageUrl = row.file
              ? await uploadProductImage(row.file, `${productId}-${colorSlug}-${idx + 1}`)
              : row.existingUrl.trim()
            return {
              id: row.id,
              colorName: row.colorName.trim(),
              colorSlug,
              colorHex: row.colorHex || '#542883',
              imageUrl,
              stockQuantity: Math.max(0, Math.floor(Number(row.stockQuantity) || 0)),
            }
          }),
        ),
      ])
      resolvedGallery = resolvedSlots.filter(Boolean)
      resolvedVariants = uploadedVariants
    } finally {
      isUploadingImage.value = false
    }

    const primaryImage = resolvedGallery[0] || resolvedVariants.find((v) => v.imageUrl)?.imageUrl || ''
    if (!primaryImage) {
      throw new Error('Debes incluir al menos una imagen válida.')
    }

    const finalVariants = resolvedVariants.map((v) => ({
      ...v,
      imageUrl: v.imageUrl || primaryImage,
    }))

    await catalog.saveProduct(
      {
        id: productId,
        title,
        type: form.categoryId,
        categoryId: form.categoryId,
        subcategoryId: form.subcategoryId || null,
        price: numericPrice,
        stockQuantity: numericStock,
        shortDescription: shortDesc,
        fullDescription: form.fullDescription.trim() || shortDesc,
        image: primaryImage,
        images: resolvedGallery.length > 0 ? resolvedGallery : [primaryImage],
        badge: form.badge.trim() || undefined,
        featured: form.featured,
        active: form.active,
      },
      {
        enabled: form.isOnSale,
        offerPrice: numericOffer,
        label: form.offerLabel.trim() || 'Oferta',
      },
      hasColorVariants.value ? finalVariants : [],
    )

    closeFormModal()
    showFeedback(
      'success',
      isEditing.value ? `"${title}" actualizado.` : `"${title}" publicado en tu catálogo.`,
    )
  } catch (error) {
    showFeedback(
      'error',
      error instanceof Error ? error.message : 'No se pudo guardar el producto.',
    )
  } finally {
    isSaving.value = false
  }
}

async function handleAdjustStock(product: Product, delta: number) {
  const nextStock = Math.max(0, product.stockQuantity + delta)
  if (nextStock === product.stockQuantity || updatingStockId.value === product.id) return

  updatingStockId.value = product.id
  try {
    await catalog.updateProductStock(product.id, nextStock)
  } catch (error) {
    showFeedback('error', error instanceof Error ? error.message : 'No se pudo actualizar stock.')
  } finally {
    updatingStockId.value = null
  }
}

async function handleAdjustVariantStock(product: Product, variant: ProductVariant, delta: number) {
  const nextStock = Math.max(0, variant.stockQuantity + delta)
  if (nextStock === variant.stockQuantity || updatingVariantId.value === variant.id) return

  updatingVariantId.value = variant.id
  try {
    await catalog.updateVariantStock(variant.id, product.id, nextStock)
  } catch (error) {
    showFeedback(
      'error',
      error instanceof Error ? error.message : 'No se pudo actualizar el stock del color.',
    )
  } finally {
    updatingVariantId.value = null
  }
}

async function handleToggleActive(product: Product) {
  try {
    await catalog.toggleProductActive(product)
    showFeedback(
      'success',
      product.active === false
        ? `"${product.title}" visible en tienda.`
        : `"${product.title}" ocultado.`,
    )
  } catch (error) {
    showFeedback('error', error instanceof Error ? error.message : 'Error al actualizar estado.')
  }
}

async function handleDeleteProduct(product: Product) {
  if (confirmingDeleteProductId.value !== product.id) {
    confirmingDeleteProductId.value = product.id
    return
  }

  deletingProductId.value = product.id
  try {
    await catalog.deleteProduct(product.id)
    confirmingDeleteProductId.value = null
    showFeedback('success', `"${product.title}" eliminado del inventario.`)
  } catch (error) {
    showFeedback('error', error instanceof Error ? error.message : 'No se pudo eliminar.')
  } finally {
    deletingProductId.value = null
  }
}

onMounted(async () => {
  completeIntro()

  if (!supabase) {
    isAuthLoading.value = false
    return
  }

  const { data } = await supabase.auth.getSession()
  session.value = data.session
  isAuthLoading.value = false

  if (!session.value) {
    await router.replace('/login')
    return
  }

  await catalog.fetchAdminProducts()

  const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
    session.value = nextSession
    if (nextSession) {
      await catalog.fetchAdminProducts()
    } else {
      await router.replace('/login')
    }
  })

  authUnsubscribe = () => listener.subscription.unsubscribe()
})

onUnmounted(() => {
  revokeAllSlotPreviews()
  if (feedbackTimer) clearTimeout(feedbackTimer)
  authUnsubscribe?.()
})
</script>

<template>
  <section class="admin-page">
    <div class="admin-ambient admin-ambient--pink" aria-hidden="true"></div>
    <div class="admin-ambient admin-ambient--lavender" aria-hidden="true"></div>

    <div class="container admin-shell">
      <!-- Encabezado minimalista: solo logo + título de la marca a la izquierda y Salir a la derecha -->
      <header v-if="session" class="admin-header">
        <RouterLink to="/" class="admin-brand" title="Ir al catálogo público">
          <BrandLogo size="sm" />
          <span class="admin-brand__name">{{ storeConfig.brandName }}</span>
        </RouterLink>

        <button type="button" class="admin-logout-btn" @click="handleLogout">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" x2="9" y1="12" y2="12" />
          </svg>
          <span>Salir</span>
        </button>
      </header>

      <!-- Caso 1: Supabase no configurado -->
      <div v-if="!isSupabaseConfigured" class="surface-card admin-setup">
        <BrandLogo size="sm" />
        <span class="pill-eyebrow">Configuración pendiente</span>
        <h1 class="page-title">Conecta Supabase</h1>
        <p class="page-subtitle">
          Agrega <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en Vercel y
          ejecuta <code>supabase/schema.sql</code>.
        </p>
        <RouterLink to="/" class="btn-primary">Volver al catálogo</RouterLink>
      </div>

      <!-- Caso 2: Verificando sesión -->
      <div v-else-if="isAuthLoading || !session" class="surface-card admin-center">
        <div class="admin-spinner" aria-hidden="true"></div>
        <p class="page-subtitle">Verificando acceso...</p>
      </div>

      <!-- Caso 3: Panel de gestión -->
      <div v-else class="admin-workspace">
        <div class="workspace-head">
          <div>
            <span class="pill-eyebrow">Panel de Inventario</span>
            <h1 class="page-title">
              {{ activeTab === 'products' ? 'Tus Productos' : 'Categorías y Subcategorías' }}
            </h1>
          </div>

          <div class="segmented-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              class="segmented-tab"
              :class="{ 'is-active': activeTab === 'products' }"
              :aria-selected="activeTab === 'products'"
              @click="activeTab = 'products'"
            >
              Productos
              <span class="tab-count tabular-nums">{{ catalog.adminProducts.length }}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="segmented-tab"
              :class="{ 'is-active': activeTab === 'categories' }"
              :aria-selected="activeTab === 'categories'"
              @click="activeTab = 'categories'"
            >
              Categorías
              <span class="tab-count tabular-nums">{{ catalog.adminCategories.length }}</span>
            </button>
          </div>
        </div>

        <div
          v-if="feedback"
          class="toast-banner"
          :class="feedback.type === 'error' ? 'toast-banner--error' : 'toast-banner--success'"
          role="status"
          aria-live="polite"
        >
          {{ feedback.text }}
        </div>

        <!-- TAB 1: PRODUCTOS -->
        <template v-if="activeTab === 'products'">
          <div class="action-bar">
            <div class="search-box">
              <svg
                class="search-box__icon"
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                v-model="adminSearch"
                type="search"
                placeholder="Buscar producto, categoría o subcategoría..."
                class="search-box__input"
              />
            </div>

            <button type="button" class="btn-primary action-bar__cta" @click="openCreateModal">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.4"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
              <span>Nuevo producto</span>
            </button>
          </div>

          <div
            v-if="catalog.adminCategories.length > 0 && !catalog.isAdminLoading"
            class="admin-filter-strip"
            aria-label="Filtrar productos por categoría"
          >
            <div class="admin-filter-row" role="tablist" aria-label="Categorías">
              <button
                type="button"
                role="tab"
                class="admin-filter-chip"
                :class="{ 'is-active': selectedAdminCategoryId === 'all' }"
                :aria-selected="selectedAdminCategoryId === 'all'"
                @click="selectedAdminCategoryId = 'all'"
              >
                <span>Todas</span>
                <span class="admin-filter-chip__count tabular-nums">
                  {{ catalog.adminProducts.length }}
                </span>
              </button>

              <button
                v-for="cat in catalog.adminCategories"
                :key="cat.id"
                type="button"
                role="tab"
                class="admin-filter-chip"
                :class="{ 'is-active': selectedAdminCategoryId === cat.id }"
                :aria-selected="selectedAdminCategoryId === cat.id"
                @click="selectedAdminCategoryId = cat.id"
              >
                <span>{{ cat.label }}</span>
                <span class="admin-filter-chip__count tabular-nums">
                  {{ countProductsInCategory(cat.id) }}
                </span>
              </button>
            </div>

            <div
              v-if="adminFilterSubcategories.length > 0"
              class="admin-filter-row admin-filter-row--sub"
              role="tablist"
              aria-label="Subcategorías"
            >
              <button
                type="button"
                role="tab"
                class="admin-filter-chip admin-filter-chip--sub"
                :class="{ 'is-active': selectedAdminSubcategoryId === 'all' }"
                :aria-selected="selectedAdminSubcategoryId === 'all'"
                @click="selectedAdminSubcategoryId = 'all'"
              >
                <span>Todas las subcategorías</span>
              </button>

              <button
                v-for="sub in adminFilterSubcategories"
                :key="sub.id"
                type="button"
                role="tab"
                class="admin-filter-chip admin-filter-chip--sub"
                :class="{ 'is-active': selectedAdminSubcategoryId === sub.id }"
                :aria-selected="selectedAdminSubcategoryId === sub.id"
                @click="selectedAdminSubcategoryId = sub.id"
              >
                <span>{{ sub.label }}</span>
                <span class="admin-filter-chip__count tabular-nums">
                  {{ countProductsInSubcategory(sub.id) }}
                </span>
              </button>
            </div>
          </div>

          <div v-if="catalog.isAdminLoading" class="surface-card admin-center">
            <div class="admin-spinner" aria-hidden="true"></div>
            <p class="page-subtitle">Cargando inventario...</p>
          </div>

          <div v-else-if="catalog.adminCategories.length === 0" class="surface-card empty-box">
            <div class="empty-box__icon" aria-hidden="true">✦</div>
            <h2 class="empty-box__title">Empieza creando tus categorías</h2>
            <p class="page-subtitle">
              No hay categorías predefinidas. Crea primero tus propias secciones (por ejemplo
              <strong>Tenis</strong>, <strong>Accesorios</strong> o <strong>Skincare</strong>) y
              agrega subcategorías solo si las necesitas.
            </p>
            <button type="button" class="btn-primary" @click="activeTab = 'categories'">
              Crear mi primera categoría
            </button>
          </div>

          <div v-else-if="catalog.adminProducts.length === 0" class="surface-card empty-box">
            <div class="empty-box__icon" aria-hidden="true">📷</div>
            <h2 class="empty-box__title">Aún no hay productos publicados</h2>
            <p class="page-subtitle">
              Sube hasta 3 fotos por producto directo desde tu galería o cámara.
            </p>
            <button type="button" class="btn-primary" @click="openCreateModal">
              + Agregar primer producto
            </button>
          </div>

          <div v-else-if="filteredAdminProducts.length === 0" class="surface-card empty-box">
            <div class="empty-box__icon" aria-hidden="true">🔎</div>
            <h2 class="empty-box__title">Sin productos en este filtro</h2>
            <p class="page-subtitle">
              No hay productos que coincidan con la categoría o búsqueda seleccionada.
            </p>
            <div class="empty-box__actions">
              <button
                v-if="hasActiveAdminFilters"
                type="button"
                class="btn-outline"
                @click="resetAdminProductFilters"
              >
                Ver todos
              </button>
              <button type="button" class="btn-primary" @click="openCreateModal">
                + Nuevo producto aquí
              </button>
            </div>
          </div>

          <div v-else class="inventory-list">
            <article
              v-for="product in filteredAdminProducts"
              :key="product.id"
              class="product-row"
              :class="{ 'is-hidden': product.active === false }"
            >
              <div class="product-row__thumb-wrap">
                <img :src="product.image" :alt="product.title" class="product-row__thumb" />
                <span
                  v-if="getProductImages(product).length > 1"
                  class="thumb-count tabular-nums"
                  :title="`${getProductImages(product).length} imágenes`"
                >
                  {{ getProductImages(product).length }} fotos
                </span>
              </div>

              <div class="product-row__info">
                <div class="product-row__tags">
                  <span class="tag">
                    {{ resolveCategoryLabel(product, catalog.adminCategories) }}
                  </span>
                  <span v-if="product.subcategoryName" class="tag tag--sub">
                    {{ product.subcategoryName }}
                  </span>
                  <span v-if="product.isOnSale" class="tag tag--offer">
                    {{
                      getDiscountPercent(product)
                        ? `-${getDiscountPercent(product)}%`
                        : 'Oferta'
                    }}
                  </span>
                  <span v-if="product.active === false" class="tag tag--muted">Oculto</span>
                </div>

                <h3 class="product-row__title">{{ product.title }}</h3>

                <div class="product-row__pricing">
                  <span v-if="product.isOnSale" class="price-old tabular-nums">
                    {{ formatPrice(product.price) }}
                  </span>
                  <strong class="price-current tabular-nums" :class="{ 'is-offer': product.isOnSale }">
                    {{ formatPrice(getEffectivePrice(product)) }}
                  </strong>
                </div>

                <!-- Stock rápido por color cuando el producto tiene variantes -->
                <div
                  v-if="product.variants && product.variants.length > 0"
                  class="variant-stock-list"
                  aria-label="Stock por color"
                >
                  <div
                    v-for="variant in product.variants"
                    :key="variant.id"
                    class="variant-stock-pill"
                    :class="{ 'is-zero': variant.stockQuantity <= 0 }"
                  >
                    <span
                      class="variant-dot"
                      :style="{ backgroundColor: variant.colorHex }"
                      aria-hidden="true"
                    ></span>
                    <span class="variant-stock-pill__name">{{ variant.colorName }}</span>
                    <button
                      type="button"
                      class="variant-step-btn"
                      :disabled="variant.stockQuantity <= 0 || updatingVariantId === variant.id"
                      :aria-label="`Restar 1 a ${variant.colorName}`"
                      @click="handleAdjustVariantStock(product, variant, -1)"
                    >
                      −
                    </button>
                    <strong class="variant-stock-pill__qty tabular-nums">
                      {{ variant.stockQuantity }}
                    </strong>
                    <button
                      type="button"
                      class="variant-step-btn"
                      :disabled="updatingVariantId === variant.id"
                      :aria-label="`Sumar 1 a ${variant.colorName}`"
                      @click="handleAdjustVariantStock(product, variant, 1)"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div class="product-row__controls">
                <div
                  v-if="product.variants && product.variants.length > 0"
                  class="stock-widget"
                  :aria-label="`Stock total de ${product.title}`"
                >
                  <span class="stock-widget__label">Stock total</span>
                  <strong
                    class="stock-total-pill tabular-nums"
                    :class="{ 'is-zero': product.stockQuantity <= 0 }"
                  >
                    {{ product.stockQuantity }} u.
                  </strong>
                </div>

                <div v-else class="stock-widget" :aria-label="`Stock de ${product.title}`">
                  <span class="stock-widget__label">Stock</span>
                  <div class="stock-stepper">
                    <button
                      type="button"
                      class="stock-stepper__btn"
                      :disabled="product.stockQuantity <= 0 || updatingStockId === product.id"
                      aria-label="Restar 1 al stock"
                      @click="handleAdjustStock(product, -1)"
                    >
                      −
                    </button>
                    <strong
                      class="stock-stepper__val tabular-nums"
                      :class="{ 'is-zero': product.stockQuantity <= 0 }"
                    >
                      {{ product.stockQuantity }}
                    </strong>
                    <button
                      type="button"
                      class="stock-stepper__btn"
                      :disabled="updatingStockId === product.id"
                      aria-label="Sumar 1 al stock"
                      @click="handleAdjustStock(product, 1)"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div class="row-actions">
                  <button type="button" class="chip-btn" @click="openEditModal(product)">
                    Editar
                  </button>
                  <button type="button" class="chip-btn" @click="handleToggleActive(product)">
                    {{ product.active === false ? 'Mostrar' : 'Ocultar' }}
                  </button>
                  <button
                    type="button"
                    class="chip-btn chip-btn--danger"
                    :disabled="deletingProductId === product.id"
                    @click="handleDeleteProduct(product)"
                  >
                    {{
                      deletingProductId === product.id
                        ? '...'
                        : confirmingDeleteProductId === product.id
                          ? '¿Seguro?'
                          : 'Eliminar'
                    }}
                  </button>
                </div>
              </div>
            </article>
          </div>
        </template>

        <!-- TAB 2: CATEGORÍAS Y SUBCATEGORÍAS -->
        <template v-else>
          <form class="surface-card cat-creator" @submit.prevent="handleCreateCategory">
            <div>
              <h2 class="section-subtitle">Nueva categoría</h2>
              <p class="page-subtitle">
                Crea las secciones de tu tienda y agrega subcategorías solo en las que necesites
                mayor detalle.
              </p>
            </div>
            <div class="cat-creator__fields">
              <input
                v-model="newCategoryName"
                type="text"
                required
                placeholder="Nombre (ej. Tenis, Vestidos, Velas...)"
                class="field__input"
              />
              <input
                v-model="newCategoryDesc"
                type="text"
                placeholder="Descripción breve (opcional)"
                class="field__input"
              />
              <button type="submit" class="btn-primary" :disabled="isSavingCategory">
                {{ isSavingCategory ? 'Creando...' : '+ Crear' }}
              </button>
            </div>
          </form>

          <div v-if="catalog.adminCategories.length === 0" class="surface-card empty-box">
            <p class="page-subtitle">Todavía no creaste ninguna categoría.</p>
          </div>

          <div v-else class="cat-grid">
            <article v-for="cat in catalog.adminCategories" :key="cat.id" class="surface-card cat-card">
              <div class="cat-card__head">
                <div>
                  <h3 class="cat-card__name">
                    {{ cat.label }}
                    <span class="cat-card__count tabular-nums">
                      · {{ countProductsInCategory(cat.id) }}
                    </span>
                  </h3>
                  <p v-if="cat.description" class="cat-card__desc">{{ cat.description }}</p>
                </div>

                <button
                  type="button"
                  class="chip-btn chip-btn--danger"
                  @click="handleDeleteCategory(cat.id, cat.label)"
                >
                  Eliminar
                </button>
              </div>

              <div class="subcat-block">
                <span class="subcat-block__label">Subcategorías opcionales</span>

                <div
                  v-if="catalog.getAdminSubcategoriesForCategory(cat.id).length > 0"
                  class="subcat-list"
                >
                  <span
                    v-for="sub in catalog.getAdminSubcategoriesForCategory(cat.id)"
                    :key="sub.id"
                    class="subcat-pill"
                  >
                    <span>{{ sub.label }}</span>
                    <button
                      type="button"
                      class="subcat-pill__del"
                      :aria-label="`Quitar subcategoría ${sub.label}`"
                      @click="handleDeleteSubcategory(sub.id, sub.label)"
                    >
                      ×
                    </button>
                  </span>
                </div>
                <p v-else class="subcat-hint">
                  Sin subcategorías — los productos pertenecen directamente a {{ cat.label }}.
                </p>

                <form
                  class="subcat-form"
                  @submit.prevent="handleCreateSubcategory(cat.id)"
                >
                  <input
                    v-model="newSubcategoryByCat[cat.id]"
                    type="text"
                    placeholder="Añadir subcategoría (ej. Correr, Paseo, Nike...)"
                    class="field__input subcat-form__input"
                  />
                  <button
                    type="submit"
                    class="btn-secondary"
                    :disabled="savingSubForCatId === cat.id"
                  >
                    {{ savingSubForCatId === cat.id ? '...' : '+ Añadir' }}
                  </button>
                </form>
              </div>
            </article>
          </div>
        </template>
      </div>
    </div>

    <!-- Modal Crear / Editar Producto con Galería de 3 Imágenes -->
    <Teleport to="body">
      <div
        v-if="isFormOpen"
        class="modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-form-title"
        @click.self="closeFormModal"
      >
        <div class="editor-modal">
          <header class="editor-modal__head">
            <div>
              <span class="pill-eyebrow">{{ isEditing ? 'Editar artículo' : 'Nuevo artículo' }}</span>
              <h2 id="product-form-title" class="editor-modal__title">
                {{ isEditing ? form.title || 'Editar producto' : 'Publicar en catálogo' }}
              </h2>
            </div>
            <button
              type="button"
              class="editor-modal__close"
              aria-label="Cerrar formulario"
              @click="closeFormModal"
            >
              ✕
            </button>
          </header>

          <form
            id="admin-product-form"
            class="editor-modal__body"
            @submit.prevent="handleSaveProduct"
          >
            <!-- Galería editable de 3 imágenes -->
            <div class="gallery-section">
              <div class="gallery-section__head">
                <span class="field__label">Fotos del producto (hasta 3 imágenes) *</span>
                <span class="gallery-section__hint">Toca cualquier cuadro para subir o cambiar</span>
              </div>

              <div class="gallery-slots">
                <div
                  v-for="(slot, idx) in imageSlots"
                  :key="idx"
                  class="photo-slot"
                  :class="{ 'photo-slot--primary': idx === 0, 'has-image': Boolean(getSlotDisplayUrl(slot)) }"
                >
                  <label :for="`product-photo-slot-${idx}`" class="photo-slot__trigger">
                    <img
                      v-if="getSlotDisplayUrl(slot)"
                      :src="getSlotDisplayUrl(slot)"
                      :alt="`Imagen ${idx + 1} del producto`"
                      class="photo-slot__img"
                    />
                    <div v-else class="photo-slot__empty">
                      <span class="photo-slot__plus" aria-hidden="true">+</span>
                      <span class="photo-slot__caption">
                        {{ idx === 0 ? 'Portada *' : `Foto ${idx + 1}` }}
                      </span>
                    </div>

                    <span v-if="idx === 0 && getSlotDisplayUrl(slot)" class="photo-slot__badge">
                      Portada
                    </span>
                    <span v-if="getSlotDisplayUrl(slot)" class="photo-slot__change">
                      Cambiar
                    </span>
                  </label>

                  <button
                    v-if="getSlotDisplayUrl(slot)"
                    type="button"
                    class="photo-slot__remove"
                    :aria-label="`Quitar imagen ${idx + 1}`"
                    @click="clearImageSlot(idx)"
                  >
                    ×
                  </button>

                  <input
                    :id="`product-photo-slot-${idx}`"
                    type="file"
                    accept="image/*"
                    class="sr-only"
                    @change="onSlotFileSelected(idx, $event)"
                  />
                </div>
              </div>
            </div>

            <div class="field">
              <label for="prod-title" class="field__label">Nombre del producto *</label>
              <input
                id="prod-title"
                v-model="form.title"
                type="text"
                required
                placeholder="Ej. Tenis Runner Pro Rosa"
                class="field__input"
              />
            </div>

            <div class="field-row">
              <div class="field">
                <label for="prod-cat" class="field__label">Categoría *</label>
                <select id="prod-cat" v-model="form.categoryId" required class="field__input">
                  <option
                    v-for="cat in catalog.adminCategories"
                    :key="cat.id"
                    :value="cat.id"
                  >
                    {{ cat.label }}
                  </option>
                </select>
              </div>

              <div v-if="formSubcategories.length > 0" class="field">
                <label for="prod-subcat" class="field__label">Subcategoría (opcional)</label>
                <select id="prod-subcat" v-model="form.subcategoryId" class="field__input">
                  <option value="">General (sin subcategoría)</option>
                  <option v-for="sub in formSubcategories" :key="sub.id" :value="sub.id">
                    {{ sub.label }}
                  </option>
                </select>
              </div>
            </div>

            <div class="field-row">
              <div class="field">
                <label for="prod-price" class="field__label">
                  Precio regular ({{ storeConfig.currencySymbol }}) *
                </label>
                <input
                  id="prod-price"
                  v-model="form.price"
                  type="number"
                  min="0.5"
                  step="0.5"
                  required
                  placeholder="120"
                  class="field__input"
                />
              </div>

              <div v-if="!hasColorVariants" class="field">
                <label for="prod-stock" class="field__label">Stock (unidades) *</label>
                <input
                  id="prod-stock"
                  v-model="form.stockQuantity"
                  type="number"
                  min="0"
                  step="1"
                  required
                  placeholder="10"
                  class="field__input"
                />
              </div>

              <div v-else class="field">
                <span class="field__label">Stock total (suma de colores)</span>
                <div class="stock-auto-box tabular-nums">
                  {{ totalVariantStock }} {{ totalVariantStock === 1 ? 'unidad' : 'unidades' }}
                </div>
              </div>
            </div>

            <!-- Bloque de Variantes de Color -->
            <div class="variants-panel">
              <div class="variants-panel__head">
                <label class="switch-check">
                  <input v-model="hasColorVariants" type="checkbox" />
                  <span>Este producto tiene colores</span>
                </label>
                <span v-if="hasColorVariants" class="variants-panel__hint">
                  Foto y stock independiente por color
                </span>
              </div>

              <div v-if="hasColorVariants" class="variants-editor">
                <div
                  v-for="(row, idx) in variantRows"
                  :key="idx"
                  class="variant-card"
                >
                  <div class="variant-card__photo-col">
                    <label
                      :for="`variant-photo-${idx}`"
                      class="variant-photo-slot"
                      :class="{ 'has-image': Boolean(getSlotDisplayUrl(row)) }"
                    >
                      <img
                        v-if="getSlotDisplayUrl(row)"
                        :src="getSlotDisplayUrl(row)"
                        :alt="row.colorName || `Color ${idx + 1}`"
                        class="variant-photo-slot__img"
                      />
                      <span v-else class="variant-photo-slot__empty">
                        <span>+</span>
                        <small>Foto</small>
                      </span>
                    </label>
                    <button
                      v-if="getSlotDisplayUrl(row)"
                      type="button"
                      class="variant-photo-clear"
                      :aria-label="`Quitar foto de color ${idx + 1}`"
                      @click="clearVariantPhoto(idx)"
                    >
                      ×
                    </button>
                    <input
                      :id="`variant-photo-${idx}`"
                      type="file"
                      accept="image/*"
                      class="sr-only"
                      @change="onVariantFileSelected(idx, $event)"
                    />
                  </div>

                  <div class="variant-card__fields">
                    <div class="variant-card__top-row">
                      <input
                        v-model="row.colorName"
                        type="text"
                        required
                        placeholder="Ej. Negro, Lila, Rosado..."
                        class="field__input variant-input"
                      />
                      <label
                        class="color-picker-wrap"
                        title="Elegir tono exacto"
                      >
                        <input v-model="row.colorHex" type="color" class="color-picker-input" />
                      </label>
                      <input
                        v-model="row.stockQuantity"
                        type="number"
                        min="0"
                        step="1"
                        required
                        aria-label="Stock de este color"
                        placeholder="0"
                        class="field__input variant-stock-input tabular-nums"
                      />
                      <button
                        v-if="variantRows.length > 1"
                        type="button"
                        class="variant-remove-btn"
                        :aria-label="`Quitar color ${row.colorName || idx + 1}`"
                        @click="removeVariantRow(idx)"
                      >
                        ×
                      </button>
                    </div>

                    <div class="preset-swatches" aria-label="Colores rápidos">
                      <button
                        v-for="preset in COLOR_PRESETS"
                        :key="preset.name"
                        type="button"
                        class="preset-swatch"
                        :class="{ 'is-selected': row.colorHex.toLowerCase() === preset.hex.toLowerCase() }"
                        :style="{ backgroundColor: preset.hex }"
                        :title="preset.name"
                        :aria-label="`Color ${preset.name}`"
                        @click="applyPresetColor(idx, preset)"
                      ></button>
                    </div>
                  </div>
                </div>

                <button type="button" class="btn-outline add-variant-btn" @click="addVariantRow">
                  + Agregar otro color
                </button>
              </div>
            </div>

            <!-- Bloque de Oferta -->
            <div class="offer-panel">
              <label class="switch-check">
                <input v-model="form.isOnSale" type="checkbox" />
                <span>Poner en oferta</span>
                <span v-if="liveDiscountPreview" class="offer-pct-pill">
                  -{{ liveDiscountPreview }}%
                </span>
              </label>

              <div v-if="form.isOnSale" class="field-row">
                <div class="field">
                  <label for="prod-offer-price" class="field__label">
                    Precio oferta ({{ storeConfig.currencySymbol }}) *
                  </label>
                  <input
                    id="prod-offer-price"
                    v-model="form.offerPrice"
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    placeholder="95"
                    class="field__input"
                  />
                </div>

                <div class="field">
                  <label for="prod-offer-label" class="field__label">Etiqueta</label>
                  <input
                    id="prod-offer-label"
                    v-model="form.offerLabel"
                    type="text"
                    placeholder="Oferta"
                    class="field__input"
                  />
                </div>
              </div>
            </div>

            <div class="field">
              <label for="prod-short-desc" class="field__label">Descripción breve *</label>
              <textarea
                id="prod-short-desc"
                v-model="form.shortDescription"
                rows="2"
                required
                placeholder="Resumen corto para la tarjeta y WhatsApp..."
                class="field__textarea"
              ></textarea>
            </div>

            <div class="field">
              <label for="prod-full-desc" class="field__label">Descripción completa (opcional)</label>
              <textarea
                id="prod-full-desc"
                v-model="form.fullDescription"
                rows="3"
                placeholder="Tallas, materiales, medidas o cuidados..."
                class="field__textarea"
              ></textarea>
            </div>

            <div class="toggles-bar">
              <label class="switch-check">
                <input v-model="form.active" type="checkbox" />
                <span>Visible en tienda</span>
              </label>
              <label class="switch-check">
                <input v-model="form.featured" type="checkbox" />
                <span>Destacado</span>
              </label>
            </div>
          </form>

          <footer class="editor-modal__foot">
            <button type="button" class="btn-secondary" @click="closeFormModal">Cancelar</button>
            <button
              type="submit"
              form="admin-product-form"
              class="btn-primary"
              :disabled="isSaving"
            >
              {{
                isUploadingImage
                  ? 'Subiendo fotos...'
                  : isSaving
                    ? 'Guardando...'
                    : isEditing
                      ? 'Guardar cambios'
                      : 'Publicar producto'
              }}
            </button>
          </footer>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.admin-page {
  position: relative;
  min-height: 100vh;
  padding: 1.25rem 0 4.5rem;
  overflow-x: clip;
}

.admin-ambient {
  position: fixed;
  border-radius: 50%;
  filter: blur(90px);
  pointer-events: none;
  z-index: 0;
}

.admin-ambient--pink {
  width: 380px;
  height: 380px;
  top: -140px;
  left: -80px;
  background: rgba(255, 214, 224, 0.55);
}

.admin-ambient--lavender {
  width: 340px;
  height: 340px;
  bottom: -120px;
  right: -80px;
  background: rgba(195, 177, 225, 0.35);
}

.admin-shell {
  position: relative;
  z-index: 1;
  max-width: 960px;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

/* Encabezado minimalista transparente (como el catálogo) */
.admin-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.35rem 0.15rem;
}

.admin-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
}

.admin-brand__name {
  font-weight: 700;
  font-size: 1rem;
  letter-spacing: 0.16em;
  color: var(--color-5);
}

.admin-logout-btn {
  height: 40px;
  padding: 0 1.05rem;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.78);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid var(--border-subtle);
  color: var(--color-5);
  font-size: 0.85rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  box-shadow: 0 4px 14px -4px rgba(74, 78, 105, 0.1);
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease,
    transform 0.15s ease;
}

.admin-logout-btn:hover {
  background: var(--color-3);
  border-color: var(--color-3);
  transform: translateY(-1px);
}

.admin-logout-btn:active {
  transform: scale(0.96);
}

/* Workspace */
.admin-workspace {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.workspace-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem;
}

.pill-eyebrow {
  display: inline-block;
  padding: 0.2rem 0.65rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  margin-bottom: 0.35rem;
}

.page-title {
  font-size: clamp(1.5rem, 3.2vw, 2.05rem);
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--ink-primary);
  line-height: 1.15;
}

.section-subtitle {
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--ink-primary);
  margin-bottom: 0.2rem;
}

.page-subtitle {
  font-size: 0.9rem;
  color: var(--ink-secondary);
  line-height: 1.5;
}

.segmented-tabs {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.3rem;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-card);
}

.segmented-tab {
  height: 38px;
  padding: 0 1.05rem;
  border-radius: var(--radius-pill);
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--ink-secondary);
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  transition:
    background-color 0.2s ease,
    color 0.2s ease;
}

.segmented-tab.is-active {
  background: var(--color-5);
  color: var(--color-1);
}

.tab-count {
  font-size: 0.74rem;
  padding: 0.08rem 0.46rem;
  border-radius: var(--radius-pill);
  background: rgba(84, 40, 131, 0.1);
}

.segmented-tab.is-active .tab-count {
  background: rgba(255, 214, 224, 0.28);
  color: var(--color-3);
}

.surface-card {
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(10px);
  border: 1px solid var(--border-subtle);
  border-radius: 24px;
  padding: clamp(1.25rem, 3.5vw, 1.85rem);
  box-shadow: var(--shadow-card);
}

.admin-setup,
.admin-center,
.empty-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.85rem;
}

.empty-box {
  padding: 3rem 1.5rem;
}

.empty-box__icon {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--color-2);
  color: var(--color-5);
  border: 1px solid var(--color-3);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.4rem;
}

.empty-box__title {
  font-size: 1.2rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.toast-banner {
  padding: 0.8rem 1.1rem;
  border-radius: 16px;
  font-size: 0.86rem;
  font-weight: 600;
}

.toast-banner--success {
  background: rgba(255, 214, 224, 0.6);
  border: 1px solid var(--color-3);
  color: var(--color-5);
}

.toast-banner--error {
  background: rgba(166, 38, 57, 0.1);
  border: 1px solid rgba(166, 38, 57, 0.28);
  color: #8f1d2c;
}

/* Barra de búsqueda + CTA */
.action-bar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.search-box {
  position: relative;
  flex: 1 1 260px;
  display: flex;
  align-items: center;
}

.search-box__icon {
  position: absolute;
  left: 1.05rem;
  color: var(--ink-muted);
  pointer-events: none;
}

.search-box__input {
  width: 100%;
  height: 48px;
  padding: 0 1.1rem 0 2.85rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  font-size: 0.92rem;
  box-shadow: var(--shadow-card);
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.search-box__input:focus {
  outline: none;
  border-color: var(--color-4);
  box-shadow: 0 0 0 3px var(--color-3);
}

.action-bar__cta {
  height: 48px;
  white-space: nowrap;
}

/* Filtro de categorías en Productos */
.admin-filter-strip {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.admin-filter-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: nowrap;
  overflow-x: auto;
  padding-bottom: 0.15rem;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.admin-filter-row::-webkit-scrollbar {
  display: none;
}

.admin-filter-chip {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  height: 36px;
  padding: 0 0.85rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.82rem;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease,
    color 0.2s ease,
    transform 0.15s ease;
}

.admin-filter-chip:hover {
  border-color: var(--color-4);
  color: var(--color-5);
}

.admin-filter-chip.is-active {
  background: var(--color-5);
  border-color: var(--color-5);
  color: var(--color-1);
  box-shadow: 0 6px 14px -6px rgba(84, 40, 131, 0.35);
}

.admin-filter-chip__count {
  min-width: 20px;
  height: 20px;
  padding: 0 0.35rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  color: var(--color-5);
  font-size: 0.7rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.admin-filter-chip.is-active .admin-filter-chip__count {
  background: var(--color-3);
  color: var(--color-5);
}

.admin-filter-chip--sub {
  height: 31px;
  padding: 0 0.72rem;
  font-size: 0.76rem;
  background: rgba(255, 244, 230, 0.75);
}

.admin-filter-chip--sub.is-active {
  background: var(--color-4);
  border-color: var(--color-4);
  color: var(--color-5);
  box-shadow: none;
}

.admin-filter-chip--sub.is-active .admin-filter-chip__count {
  background: var(--color-1);
  color: var(--color-5);
}

.empty-box__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.6rem;
  margin-top: 0.25rem;
}

/* Lista de productos */
.inventory-list {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.product-row {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 22px;
  padding: 0.95rem 1.05rem;
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr) auto;
  align-items: center;
  gap: 1.05rem;
  box-shadow: var(--shadow-card);
  transition:
    transform 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.product-row:hover {
  transform: translateY(-2px);
  border-color: var(--color-4);
  box-shadow: var(--shadow-card-hover);
}

.product-row.is-hidden {
  opacity: 0.65;
}

.product-row__thumb-wrap {
  position: relative;
  width: 88px;
  height: 88px;
  border-radius: 16px;
  overflow: hidden;
  background: var(--bg-image);
}

.product-row__thumb {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumb-count {
  position: absolute;
  bottom: 5px;
  right: 5px;
  padding: 0.1rem 0.42rem;
  border-radius: var(--radius-pill);
  background: rgba(84, 40, 131, 0.85);
  color: #ffffff;
  font-size: 0.64rem;
  font-weight: 700;
}

.product-row__info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
}

.product-row__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.tag {
  font-size: 0.67rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 0.16rem 0.55rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  color: var(--color-5);
}

.tag--sub {
  background: rgba(195, 177, 225, 0.34);
}

.tag--offer {
  background: #d9467a;
  color: #ffffff;
}

.tag--muted {
  background: rgba(74, 78, 105, 0.16);
}

.product-row__title {
  font-size: 1.02rem;
  font-weight: 700;
  color: var(--ink-primary);
  line-height: 1.25;
}

.product-row__pricing {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
}

.price-old {
  font-size: 0.82rem;
  color: var(--ink-muted);
  text-decoration: line-through;
}

.price-current {
  font-size: 1.08rem;
  color: var(--ink-primary);
}

.price-current.is-offer {
  color: #c72c64;
}

.product-row__controls {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.6rem;
}

.stock-widget {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.stock-widget__label {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--ink-muted);
}

.stock-stepper {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.32rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  border: 1px solid var(--border-subtle);
}

.stock-stepper__btn {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--bg-surface);
  color: var(--color-5);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.15s ease;
}

.stock-stepper__btn:hover:not(:disabled) {
  background: var(--color-3);
}

.stock-stepper__btn:disabled {
  opacity: 0.35;
}

.stock-stepper__val {
  min-width: 26px;
  text-align: center;
  font-size: 0.88rem;
  color: var(--ink-primary);
}

.stock-stepper__val.is-zero {
  color: #a62639;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.38rem;
}

.chip-btn {
  height: 34px;
  padding: 0 0.85rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--color-2);
  color: var(--color-5);
  font-size: 0.78rem;
  font-weight: 600;
  transition: background-color 0.18s ease;
}

.chip-btn:hover {
  background: var(--color-3);
}

.chip-btn--danger {
  color: #a62639;
  border-color: rgba(166, 38, 57, 0.22);
}

.chip-btn--danger:hover {
  background: rgba(166, 38, 57, 0.12);
}

/* Categorías */
.cat-creator {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.cat-creator__fields {
  display: grid;
  grid-template-columns: 1fr 1.2fr auto;
  gap: 0.65rem;
}

.cat-grid {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.cat-card {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.cat-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.cat-card__name {
  font-size: 1.08rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.cat-card__count {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.cat-card__desc {
  margin-top: 0.2rem;
  font-size: 0.84rem;
  color: var(--ink-secondary);
}

.subcat-block {
  padding-top: 0.85rem;
  border-top: 1px dashed var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.subcat-block__label {
  font-size: 0.76rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
}

.subcat-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.subcat-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.3rem 0.65rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
  font-size: 0.82rem;
  font-weight: 700;
}

.subcat-pill__del {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.78);
  color: var(--color-5);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.subcat-hint {
  font-size: 0.82rem;
  color: var(--ink-muted);
}

.subcat-form {
  display: flex;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.subcat-form__input {
  flex: 1 1 220px;
}

/* Botones principales */
.btn-primary {
  height: 46px;
  padding: 0 1.35rem;
  border-radius: var(--radius-pill);
  background: var(--color-5);
  color: var(--color-1);
  font-size: 0.9rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  box-shadow: 0 10px 24px -10px rgba(84, 40, 131, 0.45);
  transition:
    background-color 0.2s ease,
    color 0.2s ease,
    transform 0.15s ease;
}

.btn-primary:hover:not(:disabled) {
  background: var(--color-3);
  color: var(--color-5);
  transform: translateY(-1px);
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: wait;
}

.btn-secondary {
  height: 46px;
  padding: 0 1.15rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--color-5);
  font-size: 0.86rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.18s ease;
}

.btn-secondary:hover {
  background: var(--color-3);
}

/* Modal editor de producto + Galería de 3 fotos */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  padding: 1rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(74, 78, 105, 0.5);
  backdrop-filter: blur(8px);
}

.editor-modal {
  width: 100%;
  max-width: 560px;
  max-height: 92vh;
  background: var(--bg-surface);
  border-radius: 28px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: var(--shadow-modal);
}

.editor-modal__head {
  padding: 1.1rem 1.4rem;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--color-2);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.editor-modal__title {
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.editor-modal__close {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--color-1);
  border: 1px solid var(--border-subtle);
  color: var(--ink-primary);
  font-weight: 700;
}

.editor-modal__close:hover {
  background: var(--color-3);
}

.editor-modal__body {
  flex: 1;
  overflow-y: auto;
  padding: 1.2rem 1.4rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.editor-modal__foot {
  padding: 0.95rem 1.4rem calc(1.1rem + env(safe-area-inset-bottom));
  border-top: 1px solid var(--border-subtle);
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  gap: 0.65rem;
}

/* Galería 3 slots */
.gallery-section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.gallery-section__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.gallery-section__hint {
  font-size: 0.74rem;
  color: var(--ink-muted);
}

.gallery-slots {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.65rem;
}

.photo-slot {
  position: relative;
  aspect-ratio: 1 / 1;
  border-radius: 18px;
  border: 2px dashed var(--color-4);
  background: var(--color-2);
  overflow: hidden;
  transition:
    border-color 0.2s ease,
    transform 0.15s ease;
}

.photo-slot--primary {
  border-color: var(--color-5);
}

.photo-slot.has-image {
  border-style: solid;
  border-color: var(--border-subtle);
}

.photo-slot__trigger {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.photo-slot__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.photo-slot__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.2rem;
  color: var(--ink-secondary);
  text-align: center;
  padding: 0.5rem;
}

.photo-slot__plus {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--bg-surface);
  color: var(--color-5);
  font-size: 1.35rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 10px rgba(74, 78, 105, 0.1);
}

.photo-slot__caption {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--color-5);
}

.photo-slot__badge {
  position: absolute;
  top: 6px;
  left: 6px;
  padding: 0.14rem 0.48rem;
  border-radius: var(--radius-pill);
  background: var(--color-5);
  color: #ffffff;
  font-size: 0.64rem;
  font-weight: 700;
}

.photo-slot__change {
  position: absolute;
  bottom: 6px;
  left: 50%;
  transform: translateX(-50%);
  padding: 0.18rem 0.6rem;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.92);
  color: var(--color-5);
  font-size: 0.7rem;
  font-weight: 700;
  white-space: nowrap;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
}

.photo-slot__remove {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.94);
  color: #a62639;
  font-size: 1rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.field-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.field__label {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink-secondary);
}

.field__input,
.field__textarea {
  width: 100%;
  padding: 0.68rem 0.92rem;
  border-radius: 14px;
  border: 1px solid var(--border-subtle);
  background: var(--color-2);
  font-size: 0.9rem;
  color: var(--ink-primary);
}

.field__input:focus,
.field__textarea:focus {
  outline: none;
  background: var(--color-1);
  border-color: var(--color-4);
  box-shadow: 0 0 0 3px var(--color-3);
}

.offer-panel {
  padding: 0.9rem 1rem;
  border-radius: 16px;
  background: rgba(255, 214, 224, 0.36);
  border: 1px solid var(--color-3);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

/* Stock rápido por color en lista de inventario */
.variant-stock-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.35rem;
}

.variant-stock-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.16rem 0.25rem 0.16rem 0.45rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  border: 1px solid var(--border-subtle);
  font-size: 0.74rem;
}

.variant-stock-pill.is-zero {
  opacity: 0.72;
  border-color: rgba(166, 38, 57, 0.3);
  background: rgba(166, 38, 57, 0.06);
}

.variant-dot {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 1px solid rgba(84, 40, 131, 0.28);
  flex-shrink: 0;
}

.variant-stock-pill__name {
  font-weight: 600;
  color: var(--ink-primary);
  margin-right: 0.1rem;
}

.variant-stock-pill.is-zero .variant-stock-pill__name {
  text-decoration: line-through;
  color: #9e2a3b;
}

.variant-step-btn {
  width: 21px;
  height: 21px;
  border-radius: 50%;
  background: var(--bg-surface);
  color: var(--color-5);
  font-size: 0.82rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.variant-step-btn:hover:not(:disabled) {
  background: var(--color-3);
}

.variant-step-btn:disabled {
  opacity: 0.35;
}

.variant-stock-pill__qty {
  min-width: 18px;
  text-align: center;
  font-size: 0.76rem;
  color: var(--ink-primary);
}

.variant-stock-pill.is-zero .variant-stock-pill__qty {
  color: #a62639;
}

.stock-total-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 36px;
  padding: 0 0.9rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  border: 1px solid var(--border-subtle);
  color: var(--color-5);
  font-size: 0.84rem;
}

.stock-total-pill.is-zero {
  color: #a62639;
  border-color: rgba(166, 38, 57, 0.3);
}

/* Editor de variantes de color en el modal */
.stock-auto-box {
  height: 44px;
  padding: 0 0.9rem;
  border-radius: 14px;
  border: 1px dashed var(--color-4);
  background: rgba(195, 177, 225, 0.14);
  color: var(--color-5);
  font-size: 0.88rem;
  font-weight: 700;
  display: flex;
  align-items: center;
}

.variants-panel {
  padding: 0.95rem 1.05rem;
  border-radius: 18px;
  background: rgba(195, 177, 225, 0.14);
  border: 1px solid rgba(195, 177, 225, 0.55);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.variants-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.variants-panel__hint {
  font-size: 0.75rem;
  color: var(--ink-muted);
}

.variants-editor {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.variant-card {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.7rem;
  border-radius: 16px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
}

.variant-card__photo-col {
  position: relative;
  flex-shrink: 0;
}

.variant-photo-slot {
  width: 66px;
  height: 66px;
  border-radius: 14px;
  border: 1.5px dashed var(--color-4);
  background: var(--color-2);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: pointer;
}

.variant-photo-slot.has-image {
  border-style: solid;
  border-color: var(--border-subtle);
}

.variant-photo-slot__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.variant-photo-slot__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  color: var(--color-5);
  font-weight: 700;
  line-height: 1.1;
}

.variant-photo-slot__empty small {
  font-size: 0.65rem;
  font-weight: 600;
}

.variant-photo-clear {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: rgba(84, 40, 131, 0.9);
  color: #ffffff;
  font-size: 0.85rem;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.variant-card__fields {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.variant-card__top-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.variant-input {
  flex: 1;
  min-width: 0;
  height: 38px;
  padding: 0 0.75rem;
  font-size: 0.85rem;
}

.color-picker-wrap {
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  border-radius: 11px;
  border: 1px solid var(--border-subtle);
  padding: 3px;
  background: var(--bg-surface);
  cursor: pointer;
  display: inline-flex;
}

.color-picker-input {
  width: 100%;
  height: 100%;
  border: none;
  padding: 0;
  background: transparent;
  cursor: pointer;
}

.variant-stock-input {
  width: 68px;
  flex-shrink: 0;
  height: 38px;
  padding: 0 0.55rem;
  text-align: center;
  font-size: 0.85rem;
}

.variant-remove-btn {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  border-radius: 50%;
  background: rgba(166, 38, 57, 0.1);
  color: #a62639;
  font-size: 1rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.preset-swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.preset-swatch {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1.5px solid rgba(84, 40, 131, 0.22);
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease;
}

.preset-swatch:hover {
  transform: scale(1.14);
}

.preset-swatch.is-selected {
  box-shadow:
    0 0 0 2px #ffffff,
    0 0 0 3.5px var(--color-5);
}

.add-variant-btn {
  align-self: flex-start;
  height: 38px;
  font-size: 0.82rem;
}

.offer-pct-pill {
  margin-left: auto;
  padding: 0.14rem 0.55rem;
  border-radius: var(--radius-pill);
  background: #d9467a;
  color: #ffffff;
  font-size: 0.74rem;
  font-weight: 800;
}

.toggles-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 1.15rem;
}

.switch-check {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--ink-primary);
  cursor: pointer;
}

.admin-spinner {
  width: 34px;
  height: 34px;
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

@media (max-width: 720px) {
  .workspace-head {
    flex-direction: column;
    align-items: stretch;
  }

  .segmented-tabs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .segmented-tab {
    justify-content: center;
  }

  .cat-creator__fields {
    grid-template-columns: minmax(0, 1fr);
  }

  .product-row {
    grid-template-columns: 74px minmax(0, 1fr);
  }

  .product-row__thumb-wrap {
    width: 74px;
    height: 74px;
  }

  .product-row__controls {
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    padding-top: 0.65rem;
    border-top: 1px dashed var(--border-subtle);
  }

  .modal-backdrop {
    padding: 0;
    align-items: flex-end;
  }

  .editor-modal {
    max-height: 92vh;
    border-radius: 24px 24px 0 0;
  }

  .field-row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
