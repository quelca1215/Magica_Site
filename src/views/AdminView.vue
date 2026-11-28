<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import type { Session } from '@supabase/supabase-js'
import BrandLogo from '@/components/BrandLogo.vue'
import { useIntro } from '@/composables/useIntro'
import { storeConfig } from '@/config/store'
import { resolveCategoryLabel } from '@/data/products'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { useCatalogStore } from '@/stores/catalog'
import { getDiscountPercent, getEffectivePrice, type Product } from '@/types/catalog'
import { slugifyProductId, uploadProductImage } from '@/utils/imageUpload'
import { formatPrice, normalizeText } from '@/utils/whatsapp'

const catalog = useCatalogStore()
const { completeIntro } = useIntro()

const session = ref<Session | null>(null)
const isAuthLoading = ref(true)
const email = ref('')
const password = ref('')
const authError = ref<string | null>(null)
const isLoggingIn = ref(false)

const activeTab = ref<'products' | 'categories'>('products')
const adminSearch = ref('')
const feedback = ref<{ type: 'success' | 'error'; text: string } | null>(null)

const deletingProductId = ref<string | null>(null)
const confirmingDeleteProductId = ref<string | null>(null)
const updatingStockId = ref<string | null>(null)

// Gestión de categorías y subcategorías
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
const selectedFile = ref<File | null>(null)
const localPreviewUrl = ref<string | null>(null)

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
  image: string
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
  image: '',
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

const filteredAdminProducts = computed(() => {
  const query = normalizeText(adminSearch.value)
  if (!query) return catalog.adminProducts
  return catalog.adminProducts.filter((product) => {
    const cat = resolveCategoryLabel(product, catalog.adminCategories)
    const sub = product.subcategoryName ?? ''
    return normalizeText(`${product.title} ${product.shortDescription} ${cat} ${sub}`).includes(
      query,
    )
  })
})

const offersCount = computed(() => catalog.adminProducts.filter((entry) => entry.isOnSale).length)
const outOfStockCount = computed(
  () => catalog.adminProducts.filter((entry) => entry.stockQuantity <= 0).length,
)
const currentImagePreview = computed(() => localPreviewUrl.value || form.image)

function countProductsInCategory(categoryId: string): number {
  return catalog.adminProducts.filter((p) => (p.categoryId || p.type) === categoryId).length
}

function showFeedback(type: 'success' | 'error', text: string) {
  feedback.value = { type, text }
  if (feedbackTimer) clearTimeout(feedbackTimer)
  feedbackTimer = setTimeout(() => {
    feedback.value = null
  }, 5500)
}

function clearLocalPreview() {
  if (localPreviewUrl.value && typeof URL !== 'undefined') {
    URL.revokeObjectURL(localPreviewUrl.value)
  }
  localPreviewUrl.value = null
  selectedFile.value = null
}

function openCreateModal() {
  if (catalog.adminCategories.length === 0) {
    activeTab.value = 'categories'
    showFeedback('error', 'Primero crea al menos una categoría (ej. Tenis, Ropa, Accesorios).')
    return
  }

  clearLocalPreview()
  isEditing.value = false
  form.id = ''
  form.title = ''
  form.categoryId = catalog.adminCategories[0]?.id ?? ''
  form.subcategoryId = ''
  form.price = ''
  form.stockQuantity = 1
  form.isOnSale = false
  form.offerPrice = ''
  form.offerLabel = 'Oferta'
  form.shortDescription = ''
  form.fullDescription = ''
  form.image = ''
  form.badge = ''
  form.featured = false
  form.active = true
  isFormOpen.value = true
}

function openEditModal(product: Product) {
  clearLocalPreview()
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
  form.image = product.image
  form.badge = product.badge ?? ''
  form.featured = Boolean(product.featured)
  form.active = product.active !== false
  isFormOpen.value = true
}

function closeFormModal() {
  clearLocalPreview()
  isFormOpen.value = false
}

function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  clearLocalPreview()
  selectedFile.value = file
  if (typeof URL !== 'undefined') {
    localPreviewUrl.value = URL.createObjectURL(file)
  }
}

async function handleLogin() {
  if (!supabase || isLoggingIn.value) return
  isLoggingIn.value = true
  authError.value = null

  try {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.value.trim(),
      password: password.value,
    })
    if (error) {
      authError.value = 'Correo o contraseña incorrectos. Verifica tus datos en Supabase Auth.'
      return
    }
    password.value = ''
  } finally {
    isLoggingIn.value = false
  }
}

async function handleLogout() {
  if (!supabase) return
  await supabase.auth.signOut()
  session.value = null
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
    showFeedback(
      'success',
      `Subcategoría "${name}" eliminada (sus productos permanecen en la categoría padre).`,
    )
  } catch (error) {
    showFeedback('error', error instanceof Error ? error.message : 'No se pudo eliminar.')
  }
}

async function handleSaveProduct() {
  if (isSaving.value) return

  const title = form.title.trim()
  const numericPrice = Number(form.price)
  const numericStock = Math.max(0, Math.floor(Number(form.stockQuantity) || 0))
  const numericOffer = form.isOnSale ? Number(form.offerPrice) : null
  const shortDesc = form.shortDescription.trim()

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
  if (
    form.isOnSale &&
    (numericOffer === null || !Number.isFinite(numericOffer) || numericOffer < 0 || numericOffer >= numericPrice)
  ) {
    showFeedback('error', 'El precio de oferta debe ser menor que el precio regular.')
    return
  }
  if (!shortDesc) {
    showFeedback('error', 'Ingresa una descripción breve del producto.')
    return
  }
  if (!selectedFile.value && !form.image.trim()) {
    showFeedback('error', 'Selecciona una foto del producto desde tu galería o cámara.')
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

    let finalImageUrl = form.image.trim()
    if (selectedFile.value) {
      isUploadingImage.value = true
      try {
        finalImageUrl = await uploadProductImage(selectedFile.value, productId)
      } finally {
        isUploadingImage.value = false
      }
    }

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
        image: finalImageUrl,
        badge: form.badge.trim() || undefined,
        featured: form.featured,
        active: form.active,
      },
      {
        enabled: form.isOnSale,
        offerPrice: numericOffer,
        label: form.offerLabel.trim() || 'Oferta',
      },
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

async function handleToggleActive(product: Product) {
  try {
    await catalog.toggleProductActive(product)
    showFeedback(
      'success',
      product.active === false ? `"${product.title}" visible en tienda.` : `"${product.title}" ocultado.`,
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

  if (session.value) {
    await catalog.fetchAdminProducts()
  }

  const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
    session.value = nextSession
    if (nextSession) {
      await catalog.fetchAdminProducts()
    }
  })

  authUnsubscribe = () => listener.subscription.unsubscribe()
})

onUnmounted(() => {
  clearLocalPreview()
  if (feedbackTimer) clearTimeout(feedbackTimer)
  authUnsubscribe?.()
})
</script>

<template>
  <section class="admin-page">
    <div class="container admin-container">
      <!-- Caso 1: Supabase no configurado -->
      <div v-if="!isSupabaseConfigured" class="admin-card admin-setup">
        <BrandLogo size="sm" />
        <span class="admin-eyebrow">Configuración pendiente</span>
        <h1 class="admin-heading">Conecta tu base de datos Supabase (3FN)</h1>
        <p class="admin-subtitle">
          Agrega tus claves en <code>.env.local</code> y en Vercel, y ejecuta el script
          <code>supabase/schema.sql</code> en el SQL Editor de Supabase:
        </p>
        <pre class="admin-code">VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-anon-public</pre>
        <RouterLink to="/" class="admin-btn-primary">Volver al catálogo</RouterLink>
      </div>

      <!-- Caso 2: Cargando -->
      <div v-else-if="isAuthLoading" class="admin-card admin-center">
        <div class="admin-spinner" aria-hidden="true"></div>
        <p>Verificando sesión...</p>
      </div>

      <!-- Caso 3: Login -->
      <div v-else-if="!session" class="admin-card admin-login">
        <div class="admin-login__brand">
          <BrandLogo size="sm" />
          <span class="admin-eyebrow">Panel Vendedor · {{ storeConfig.brandName }}</span>
          <h1 class="admin-heading">Administrar Inventario</h1>
          <p class="admin-subtitle">
            Crea tus categorías, subcategorías, productos con fotos, ofertas y stock desde tu
            celular.
          </p>
        </div>

        <form class="admin-form" @submit.prevent="handleLogin">
          <div class="field">
            <label for="admin-email" class="field__label">Correo electrónico</label>
            <input
              id="admin-email"
              v-model="email"
              type="email"
              required
              autocomplete="email"
              placeholder="vendedor@tienda.com"
              class="field__input"
            />
          </div>

          <div class="field">
            <label for="admin-password" class="field__label">Contraseña</label>
            <input
              id="admin-password"
              v-model="password"
              type="password"
              required
              autocomplete="current-password"
              placeholder="••••••••"
              class="field__input"
            />
          </div>

          <p v-if="authError" class="admin-alert admin-alert--error" role="alert">
            {{ authError }}
          </p>

          <button type="submit" class="admin-btn-primary" :disabled="isLoggingIn">
            {{ isLoggingIn ? 'Ingresando...' : 'Ingresar al panel' }}
          </button>

          <RouterLink to="/" class="admin-back-link">← Volver a la tienda pública</RouterLink>
        </form>
      </div>

      <!-- Caso 4: Dashboard -->
      <div v-else class="admin-dashboard">
        <div class="dashboard-header">
          <div>
            <span class="admin-eyebrow">Panel Vendedor · Supabase 3FN</span>
            <h1 class="admin-heading">Inventario {{ storeConfig.brandName }}</h1>
            <p class="admin-subtitle">{{ session.user.email }}</p>
          </div>

          <div class="dashboard-header__actions">
            <RouterLink to="/" class="admin-btn-secondary">Ver tienda</RouterLink>
            <button type="button" class="admin-btn-ghost" @click="handleLogout">Salir</button>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-box">
            <span class="stat-box__label">Categorías</span>
            <strong class="stat-box__value tabular-nums">{{ catalog.adminCategories.length }}</strong>
          </div>
          <div class="stat-box">
            <span class="stat-box__label">Productos</span>
            <strong class="stat-box__value tabular-nums">{{ catalog.adminProducts.length }}</strong>
          </div>
          <div class="stat-box">
            <span class="stat-box__label">En oferta</span>
            <strong class="stat-box__value tabular-nums">{{ offersCount }}</strong>
          </div>
          <div class="stat-box">
            <span class="stat-box__label">Agotados</span>
            <strong class="stat-box__value tabular-nums">{{ outOfStockCount }}</strong>
          </div>
        </div>

        <div class="admin-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="admin-tab"
            :class="{ 'is-active': activeTab === 'products' }"
            :aria-selected="activeTab === 'products'"
            @click="activeTab = 'products'"
          >
            Productos ({{ catalog.adminProducts.length }})
          </button>
          <button
            type="button"
            role="tab"
            class="admin-tab"
            :class="{ 'is-active': activeTab === 'categories' }"
            :aria-selected="activeTab === 'categories'"
            @click="activeTab = 'categories'"
          >
            Categorías y Subcategorías ({{ catalog.adminCategories.length }})
          </button>
        </div>

        <div
          v-if="feedback"
          class="admin-alert"
          :class="feedback.type === 'error' ? 'admin-alert--error' : 'admin-alert--success'"
          role="status"
          aria-live="polite"
        >
          {{ feedback.text }}
        </div>

        <!-- TAB 1: PRODUCTOS -->
        <template v-if="activeTab === 'products'">
          <div class="toolbar">
            <input
              v-model="adminSearch"
              type="search"
              placeholder="Buscar producto, categoría o subcategoría..."
              class="toolbar__search"
            />

            <button type="button" class="admin-btn-primary toolbar__add" @click="openCreateModal">
              + Nuevo producto
            </button>
          </div>

          <div v-if="catalog.isAdminLoading" class="admin-card admin-center">
            <div class="admin-spinner" aria-hidden="true"></div>
            <p>Cargando inventario...</p>
          </div>

          <div v-else-if="catalog.adminCategories.length === 0" class="admin-card admin-empty">
            <h2>Aún no creaste ninguna categoría</h2>
            <p class="admin-subtitle">
              Tu tienda comienza completamente limpia sin categorías fijas. Crea primero tus propias
              categorías (ej. <strong>Tenis</strong>, <strong>Calzado</strong>,
              <strong>Accesorios</strong>) y subcategorías solo si las necesitas.
            </p>
            <button
              type="button"
              class="admin-btn-primary"
              @click="activeTab = 'categories'"
            >
              Crear mi primera categoría →
            </button>
          </div>

          <div v-else-if="catalog.adminProducts.length === 0" class="admin-card admin-empty">
            <h2>Ya tienes categorías listas</h2>
            <p class="admin-subtitle">
              Agrega tu primer producto subiendo la foto directo desde tu galería o cámara.
            </p>
            <button type="button" class="admin-btn-primary" @click="openCreateModal">
              + Agregar primer producto
            </button>
          </div>

          <div v-else class="inventory-list">
            <article
              v-for="product in filteredAdminProducts"
              :key="product.id"
              class="inv-item"
              :class="{ 'is-hidden-product': product.active === false }"
            >
              <img :src="product.image" :alt="product.title" class="inv-item__img" />

              <div class="inv-item__body">
                <div class="inv-item__badges">
                  <span class="chip">
                    {{ resolveCategoryLabel(product, catalog.adminCategories) }}
                  </span>
                  <span v-if="product.subcategoryName" class="chip chip--sub">
                    {{ product.subcategoryName }}
                  </span>
                  <span v-if="product.isOnSale" class="chip chip--offer">
                    {{
                      getDiscountPercent(product)
                        ? `-${getDiscountPercent(product)}% Oferta`
                        : 'Oferta'
                    }}
                  </span>
                  <span v-if="product.active === false" class="chip chip--hidden">Oculto</span>
                </div>

                <h3 class="inv-item__title">{{ product.title }}</h3>

                <div class="inv-item__price-row">
                  <span v-if="product.isOnSale" class="inv-item__old-price tabular-nums">
                    {{ formatPrice(product.price) }}
                  </span>
                  <strong
                    class="inv-item__price tabular-nums"
                    :class="{ 'is-offer': product.isOnSale }"
                  >
                    {{ formatPrice(getEffectivePrice(product)) }}
                  </strong>
                </div>
              </div>

              <div class="inv-item__right">
                <div class="stock-control" :aria-label="`Stock de ${product.title}`">
                  <span class="stock-control__label">Stock</span>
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

                <div class="inv-item__actions">
                  <button type="button" class="action-pill" @click="openEditModal(product)">
                    Editar
                  </button>
                  <button type="button" class="action-pill" @click="handleToggleActive(product)">
                    {{ product.active === false ? 'Mostrar' : 'Ocultar' }}
                  </button>
                  <button
                    type="button"
                    class="action-pill action-pill--danger"
                    :disabled="deletingProductId === product.id"
                    @click="handleDeleteProduct(product)"
                  >
                    {{
                      deletingProductId === product.id
                        ? 'Borrando...'
                        : confirmingDeleteProductId === product.id
                          ? '¿Confirmar?'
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
          <form class="admin-card cat-creator" @submit.prevent="handleCreateCategory">
            <h2 class="cat-creator__title">Crear nueva categoría</h2>
            <p class="admin-subtitle">
              Ejemplo: si vendes calzado puedes crear <strong>Tenis</strong> y luego agregar
              subcategorías opcionales como <em>Correr</em>, <em>Paseo</em>, <em>Vestir</em> o por
              marcas.
            </p>
            <div class="cat-creator__row">
              <input
                v-model="newCategoryName"
                type="text"
                required
                placeholder="Nombre de la categoría (ej. Tenis)"
                class="field__input"
              />
              <input
                v-model="newCategoryDesc"
                type="text"
                placeholder="Descripción corta (opcional)"
                class="field__input"
              />
              <button type="submit" class="admin-btn-primary" :disabled="isSavingCategory">
                {{ isSavingCategory ? 'Creando...' : '+ Crear categoría' }}
              </button>
            </div>
          </form>

          <div v-if="catalog.adminCategories.length === 0" class="admin-card admin-empty">
            <p class="admin-subtitle">Todavía no hay categorías registradas en Supabase.</p>
          </div>

          <div v-else class="cat-list">
            <article v-for="cat in catalog.adminCategories" :key="cat.id" class="admin-card cat-card">
              <div class="cat-card__top">
                <div>
                  <h3 class="cat-card__name">
                    {{ cat.label }}
                    <span class="cat-card__count tabular-nums">
                      ({{ countProductsInCategory(cat.id) }} productos)
                    </span>
                  </h3>
                  <p v-if="cat.description" class="cat-card__desc">{{ cat.description }}</p>
                </div>

                <button
                  type="button"
                  class="action-pill action-pill--danger"
                  @click="handleDeleteCategory(cat.id, cat.label)"
                >
                  Eliminar categoría
                </button>
              </div>

              <div class="subcat-section">
                <span class="subcat-section__label">Subcategorías (opcionales):</span>

                <div
                  v-if="catalog.getAdminSubcategoriesForCategory(cat.id).length > 0"
                  class="subcat-pills"
                >
                  <span
                    v-for="sub in catalog.getAdminSubcategoriesForCategory(cat.id)"
                    :key="sub.id"
                    class="subcat-tag"
                  >
                    <span>{{ sub.label }}</span>
                    <button
                      type="button"
                      class="subcat-tag__remove"
                      :aria-label="`Eliminar subcategoría ${sub.label}`"
                      @click="handleDeleteSubcategory(sub.id, sub.label)"
                    >
                      ×
                    </button>
                  </span>
                </div>
                <p v-else class="subcat-empty">
                  Sin subcategorías — todos los productos de "{{ cat.label }}" se muestran de forma
                  directa.
                </p>

                <form
                  class="subcat-add-form"
                  @submit.prevent="handleCreateSubcategory(cat.id)"
                >
                  <input
                    v-model="newSubcategoryByCat[cat.id]"
                    type="text"
                    placeholder="Agregar subcategoría (ej. Correr, Paseo, Nike...)"
                    class="field__input subcat-add-form__input"
                  />
                  <button
                    type="submit"
                    class="admin-btn-secondary"
                    :disabled="savingSubForCatId === cat.id"
                  >
                    {{ savingSubForCatId === cat.id ? 'Guardando...' : '+ Añadir' }}
                  </button>
                </form>
              </div>
            </article>
          </div>
        </template>
      </div>
    </div>

    <!-- Modal Crear / Editar Producto -->
    <Teleport to="body">
      <div
        v-if="isFormOpen"
        class="form-overlay"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-form-title"
        @click.self="closeFormModal"
      >
        <div class="form-modal">
          <header class="form-modal__header">
            <h2 id="product-form-title" class="form-modal__title">
              {{ isEditing ? 'Editar producto' : 'Nuevo producto' }}
            </h2>
            <button
              type="button"
              class="form-modal__close"
              aria-label="Cerrar formulario"
              @click="closeFormModal"
            >
              ✕
            </button>
          </header>

          <form id="admin-product-form" class="form-modal__body" @submit.prevent="handleSaveProduct">
            <div class="photo-uploader">
              <label for="product-photo-input" class="photo-uploader__box">
                <img
                  v-if="currentImagePreview"
                  :src="currentImagePreview"
                  alt="Vista previa del producto"
                  class="photo-uploader__preview"
                />
                <div v-else class="photo-uploader__placeholder">
                  <span class="photo-uploader__icon" aria-hidden="true">📷</span>
                  <strong>Toca para elegir o tomar foto</strong>
                  <span>Se optimiza automáticamente para tu tienda y WhatsApp</span>
                </div>
                <span v-if="currentImagePreview" class="photo-uploader__change">Cambiar foto</span>
              </label>
              <input
                id="product-photo-input"
                type="file"
                accept="image/*"
                class="sr-only"
                @change="onFileSelected"
              />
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
                  Precio regular ({{ storeConfig.currency }}) *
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

              <div class="field">
                <label for="prod-stock" class="field__label">Stock disponible (unidades) *</label>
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
            </div>

            <!-- Bloque de Oferta (Tabla product_offers 3FN) -->
            <div class="offer-box">
              <label class="toggle-check offer-box__toggle">
                <input v-model="form.isOnSale" type="checkbox" />
                <span>Poner producto en oferta</span>
                <span v-if="liveDiscountPreview" class="offer-preview-badge">
                  -{{ liveDiscountPreview }}%
                </span>
              </label>

              <div v-if="form.isOnSale" class="field-row offer-box__fields">
                <div class="field">
                  <label for="prod-offer-price" class="field__label">
                    Nuevo precio de oferta ({{ storeConfig.currency }}) *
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
                  <label for="prod-offer-label" class="field__label">Etiqueta de oferta</label>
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
                placeholder="Resumen corto para la tarjeta y la vista previa de WhatsApp..."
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

            <div class="toggles-row">
              <label class="toggle-check">
                <input v-model="form.active" type="checkbox" />
                <span>Visible en la tienda</span>
              </label>
              <label class="toggle-check">
                <input v-model="form.featured" type="checkbox" />
                <span>Producto destacado</span>
              </label>
            </div>
          </form>

          <footer class="form-modal__footer">
            <button type="button" class="admin-btn-secondary" @click="closeFormModal">
              Cancelar
            </button>
            <button
              type="submit"
              form="admin-product-form"
              class="admin-btn-primary"
              :disabled="isSaving"
            >
              {{
                isUploadingImage
                  ? 'Subiendo foto...'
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
  padding: calc(var(--header-height) + 1.5rem) 0 4rem;
  min-height: 80vh;
}

.admin-container {
  max-width: 980px;
}

.admin-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 24px;
  padding: clamp(1.25rem, 3.5vw, 2rem);
  box-shadow: var(--shadow-card);
}

.admin-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
  text-align: center;
}

.admin-setup,
.admin-login {
  max-width: 480px;
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.admin-login__brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.55rem;
}

.admin-eyebrow {
  display: inline-block;
  padding: 0.2rem 0.65rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
}

.admin-heading {
  font-size: clamp(1.4rem, 3vw, 1.85rem);
  font-weight: 700;
  color: var(--ink-primary);
}

.admin-subtitle {
  font-size: 0.9rem;
  color: var(--ink-secondary);
  line-height: 1.5;
}

.admin-code {
  padding: 0.85rem 1rem;
  border-radius: 12px;
  background: var(--color-2);
  border: 1px solid var(--border-subtle);
  font-size: 0.8rem;
  overflow-x: auto;
  color: var(--color-5);
}

.admin-form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.admin-dashboard {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.dashboard-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem;
}

.dashboard-header__actions {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
}

.stat-box {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 18px;
  padding: 0.85rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  box-shadow: var(--shadow-card);
}

.stat-box__label {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--ink-muted);
}

.stat-box__value {
  font-size: 1.4rem;
  color: var(--ink-primary);
}

.admin-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem;
  padding: 0.32rem;
  border-radius: var(--radius-pill);
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
}

.admin-tab {
  height: 40px;
  border-radius: var(--radius-pill);
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--ink-secondary);
  transition:
    background-color 0.2s ease,
    color 0.2s ease;
}

.admin-tab.is-active {
  background: var(--color-5);
  color: var(--color-1);
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.toolbar__search {
  flex: 1 1 240px;
  height: 46px;
  padding: 0 1.1rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  font-size: 0.92rem;
}

.toolbar__search:focus {
  outline: none;
  border-color: var(--color-4);
  box-shadow: 0 0 0 3px var(--color-3);
}

.toolbar__add {
  white-space: nowrap;
}

.admin-empty {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
}

.inventory-list {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.inv-item {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 20px;
  padding: 0.9rem;
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr) auto;
  align-items: center;
  gap: 1rem;
  box-shadow: var(--shadow-card);
}

.inv-item.is-hidden-product {
  opacity: 0.68;
}

.inv-item__img {
  width: 84px;
  height: 84px;
  border-radius: 14px;
  object-fit: cover;
  background: var(--bg-image);
}

.inv-item__body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.inv-item__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.chip {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  padding: 0.14rem 0.52rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  color: var(--color-5);
}

.chip--sub {
  background: rgba(195, 177, 225, 0.32);
}

.chip--offer {
  background: #d9467a;
  color: #ffffff;
}

.chip--hidden {
  background: rgba(74, 78, 105, 0.16);
}

.inv-item__title {
  font-size: 1rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.inv-item__price-row {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
}

.inv-item__old-price {
  font-size: 0.82rem;
  color: var(--ink-muted);
  text-decoration: line-through;
}

.inv-item__price {
  font-size: 1.05rem;
  color: var(--ink-primary);
}

.inv-item__price.is-offer {
  color: #c72c64;
}

.inv-item__right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.55rem;
}

.stock-control {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.stock-control__label {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--ink-muted);
}

.stock-stepper {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.18rem 0.3rem;
  border-radius: var(--radius-pill);
  background: var(--color-2);
  border: 1px solid var(--border-subtle);
}

.stock-stepper__btn {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--bg-surface);
  color: var(--color-5);
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.stock-stepper__btn:hover:not(:disabled) {
  background: var(--color-3);
}

.stock-stepper__btn:disabled {
  opacity: 0.35;
}

.stock-stepper__val {
  min-width: 24px;
  text-align: center;
  font-size: 0.86rem;
  color: var(--ink-primary);
}

.stock-stepper__val.is-zero {
  color: #a62639;
}

.inv-item__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.action-pill {
  height: 32px;
  padding: 0 0.78rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--color-2);
  color: var(--color-5);
  font-size: 0.78rem;
  font-weight: 600;
  transition: background-color 0.18s ease;
}

.action-pill:hover {
  background: var(--color-3);
}

.action-pill--danger {
  color: #a62639;
  border-color: rgba(166, 38, 57, 0.25);
}

.action-pill--danger:hover {
  background: rgba(166, 38, 57, 0.12);
}

/* Categories Tab */
.cat-creator {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.cat-creator__title {
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.cat-creator__row {
  display: grid;
  grid-template-columns: 1fr 1.2fr auto;
  gap: 0.65rem;
}

.cat-list {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.cat-card {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.cat-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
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

.subcat-section {
  padding-top: 0.8rem;
  border-top: 1px dashed var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.subcat-section__label {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-secondary);
}

.subcat-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.subcat-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.28rem 0.65rem;
  border-radius: var(--radius-pill);
  background: var(--color-3);
  color: var(--color-5);
  font-size: 0.82rem;
  font-weight: 700;
}

.subcat-tag__remove {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.7);
  color: var(--color-5);
  font-size: 0.9rem;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.subcat-empty {
  font-size: 0.82rem;
  color: var(--ink-muted);
}

.subcat-add-form {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.subcat-add-form__input {
  flex: 1 1 220px;
}

/* Offer Box inside Form Modal */
.offer-box {
  padding: 0.85rem 1rem;
  border-radius: 16px;
  background: rgba(255, 214, 224, 0.35);
  border: 1px solid var(--color-3);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.offer-box__toggle {
  justify-content: flex-start;
}

.offer-preview-badge {
  margin-left: auto;
  padding: 0.14rem 0.55rem;
  border-radius: var(--radius-pill);
  background: #d9467a;
  color: #ffffff;
  font-size: 0.74rem;
  font-weight: 800;
}

/* Shared Buttons & Form Styles */
.admin-btn-primary {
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
  transition: background-color 0.2s ease;
}

.admin-btn-primary:hover:not(:disabled) {
  background: var(--color-3);
  color: var(--color-5);
}

.admin-btn-primary:disabled {
  opacity: 0.6;
  cursor: wait;
}

.admin-btn-secondary {
  height: 42px;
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
}

.admin-btn-secondary:hover {
  background: var(--color-3);
}

.admin-btn-ghost {
  height: 42px;
  padding: 0 0.9rem;
  border-radius: var(--radius-pill);
  color: var(--ink-secondary);
  font-size: 0.86rem;
  font-weight: 600;
}

.admin-btn-ghost:hover {
  background: var(--color-3);
  color: var(--color-5);
}

.admin-back-link {
  text-align: center;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-secondary);
}

.admin-alert {
  padding: 0.75rem 1rem;
  border-radius: 14px;
  font-size: 0.86rem;
  font-weight: 600;
}

.admin-alert--success {
  background: rgba(255, 214, 224, 0.55);
  border: 1px solid var(--color-3);
  color: var(--color-5);
}

.admin-alert--error {
  background: rgba(166, 38, 57, 0.1);
  border: 1px solid rgba(166, 38, 57, 0.3);
  color: #8f1d2c;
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

.form-overlay {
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

.form-modal {
  width: 100%;
  max-width: 540px;
  max-height: 92vh;
  background: var(--bg-surface);
  border-radius: 26px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: var(--shadow-modal);
}

.form-modal__header {
  padding: 1.05rem 1.35rem;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--color-2);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.form-modal__title {
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--ink-primary);
}

.form-modal__close {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--color-1);
  color: var(--ink-primary);
  font-weight: 700;
}

.form-modal__body {
  flex: 1;
  overflow-y: auto;
  padding: 1.15rem 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.form-modal__footer {
  padding: 0.95rem 1.35rem calc(1.1rem + env(safe-area-inset-bottom));
  border-top: 1px solid var(--border-subtle);
  display: grid;
  grid-template-columns: 1fr 1.5fr;
  gap: 0.65rem;
}

.photo-uploader__box {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 180px;
  border-radius: 18px;
  border: 2px dashed var(--color-4);
  background: var(--color-2);
  cursor: pointer;
  overflow: hidden;
}

.photo-uploader__preview {
  width: 100%;
  max-height: 230px;
  object-fit: cover;
}

.photo-uploader__placeholder {
  padding: 1.4rem;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  color: var(--ink-secondary);
  font-size: 0.84rem;
}

.photo-uploader__icon {
  font-size: 2rem;
}

.photo-uploader__change {
  position: absolute;
  bottom: 0.65rem;
  right: 0.65rem;
  padding: 0.32rem 0.78rem;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.94);
  color: var(--color-5);
  font-size: 0.76rem;
  font-weight: 700;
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
  padding: 0.65rem 0.9rem;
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

.toggles-row {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  padding-top: 0.25rem;
}

.toggle-check {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--ink-primary);
  cursor: pointer;
}

@media (max-width: 720px) {
  .stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cat-creator__row {
    grid-template-columns: minmax(0, 1fr);
  }

  .inv-item {
    grid-template-columns: 72px minmax(0, 1fr);
  }

  .inv-item__img {
    width: 72px;
    height: 72px;
  }

  .inv-item__right {
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
  }

  .form-overlay {
    padding: 0;
    align-items: flex-end;
  }

  .form-modal {
    max-height: 92vh;
    border-radius: 24px 24px 0 0;
  }

  .field-row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
