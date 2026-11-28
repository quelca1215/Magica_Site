<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import type {
  CategoryDefinition,
  ProductCategoryId,
  SortOption,
  SubcategoryDefinition,
} from '@/types/catalog'

interface Props {
  searchQuery: string
  selectedCategory: 'all' | ProductCategoryId
  selectedSubcategory?: 'all' | string
  onlyOffers?: boolean
  sortBy: SortOption
  categories: CategoryDefinition[]
  subcategories?: SubcategoryDefinition[]
  categoryCounts: Record<string, number>
  subcategoryCounts?: Record<string, number>
  offersCount?: number
  totalProducts: number
  filteredCount: number
}

withDefaults(defineProps<Props>(), {
  selectedSubcategory: 'all',
  onlyOffers: false,
  subcategories: () => [],
  subcategoryCounts: () => ({}),
  offersCount: 0,
})

const emit = defineEmits<{
  'update:searchQuery': [value: string]
  'update:selectedCategory': [value: 'all' | ProductCategoryId]
  'update:selectedSubcategory': [value: 'all' | string]
  'update:onlyOffers': [value: boolean]
  'update:sortBy': [value: SortOption]
  reset: []
}>()

const searchInputRef = ref<HTMLInputElement | null>(null)

function onSearchInput(event: Event) {
  const target = event.target as HTMLInputElement
  emit('update:searchQuery', target.value)
}

function onSortChange(event: Event) {
  const target = event.target as HTMLSelectElement
  emit('update:sortBy', target.value as SortOption)
}

function handleGlobalShortcut(event: KeyboardEvent) {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
  const activeTag = document.activeElement?.tagName
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return
  event.preventDefault()
  searchInputRef.value?.focus()
}

onMounted(() => {
  window.addEventListener('keydown', handleGlobalShortcut)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleGlobalShortcut)
})
</script>

<template>
  <div role="search" class="catalog-filters" aria-label="Buscar y filtrar productos">
    <div class="filters-top">
      <div class="search-field">
        <svg
          class="search-field__icon"
          width="18"
          height="18"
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

        <label for="catalog-search-input" class="sr-only">Buscar productos</label>
        <input
          id="catalog-search-input"
          ref="searchInputRef"
          :value="searchQuery"
          type="search"
          class="search-field__input"
          placeholder="Buscar por nombre, categoría o descripción..."
          autocomplete="off"
          @input="onSearchInput"
        />

        <button
          v-if="searchQuery"
          type="button"
          class="search-field__clear"
          aria-label="Limpiar búsqueda"
          @click="emit('update:searchQuery', '')"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
        <kbd v-else class="search-field__shortcut" aria-hidden="true">/</kbd>
      </div>

      <div class="sort-control">
        <label for="catalog-sort-select" class="sort-control__label">Ordenar:</label>
        <div class="sort-control__wrapper">
          <select
            id="catalog-sort-select"
            :value="sortBy"
            class="sort-control__select"
            @change="onSortChange"
          >
            <option value="featured">Destacados</option>
            <option value="price-asc">Precio: menor a mayor</option>
            <option value="price-desc">Precio: mayor a menor</option>
          </select>
          <svg
            class="sort-control__chevron"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </div>
      </div>
    </div>

    <div class="filters-bottom">
      <div class="category-pills-scroll" role="group" aria-label="Filtrar por categoría">
        <button
          type="button"
          class="category-pill"
          :class="{ 'is-active': selectedCategory === 'all' && !onlyOffers }"
          :aria-pressed="selectedCategory === 'all' && !onlyOffers"
          @click="
            () => {
              emit('update:selectedCategory', 'all')
              emit('update:onlyOffers', false)
            }
          "
        >
          <span class="category-pill__dot category-pill__dot--all" aria-hidden="true"></span>
          <span>Todos</span>
          <span class="category-pill__count tabular-nums">{{ totalProducts }}</span>
        </button>

        <button
          v-if="offersCount > 0"
          type="button"
          class="category-pill category-pill--offer"
          :class="{ 'is-active': onlyOffers }"
          :aria-pressed="onlyOffers"
          @click="emit('update:onlyOffers', !onlyOffers)"
        >
          <span class="category-pill__dot category-pill__dot--offer" aria-hidden="true"></span>
          <span>En oferta</span>
          <span class="category-pill__count tabular-nums">{{ offersCount }}</span>
        </button>

        <button
          v-for="cat in categories"
          :key="cat.id"
          type="button"
          class="category-pill"
          :class="{ 'is-active': selectedCategory === cat.id }"
          :aria-pressed="selectedCategory === cat.id"
          @click="emit('update:selectedCategory', cat.id)"
        >
          <span class="category-pill__dot" aria-hidden="true"></span>
          <span>{{ cat.label }}</span>
          <span class="category-pill__count tabular-nums">{{ categoryCounts[cat.id] ?? 0 }}</span>
        </button>
      </div>

      <div class="results-meta" aria-live="polite">
        <span>
          Mostrando <strong class="tabular-nums">{{ filteredCount }}</strong> de
          <strong class="tabular-nums">{{ totalProducts }}</strong>
        </span>
        <button
          v-if="
            searchQuery ||
            selectedCategory !== 'all' ||
            selectedSubcategory !== 'all' ||
            onlyOffers ||
            sortBy !== 'featured'
          "
          type="button"
          class="results-meta__reset"
          @click="emit('reset')"
        >
          Restablecer filtros
        </button>
      </div>
    </div>

    <!-- Subcategorías dinámicas: solo se muestran si la categoría elegida tiene subcategorías -->
    <div
      v-if="subcategories.length > 0"
      class="subcategories-row"
      role="group"
      aria-label="Filtrar por subcategoría"
    >
      <span class="subcategories-row__label">Subcategoría:</span>
      <div class="category-pills-scroll">
        <button
          type="button"
          class="sub-pill"
          :class="{ 'is-active': selectedSubcategory === 'all' }"
          @click="emit('update:selectedSubcategory', 'all')"
        >
          Todas
        </button>

        <button
          v-for="sub in subcategories"
          :key="sub.id"
          type="button"
          class="sub-pill"
          :class="{ 'is-active': selectedSubcategory === sub.id }"
          @click="emit('update:selectedSubcategory', sub.id)"
        >
          <span>{{ sub.label }}</span>
          <span class="category-pill__count tabular-nums">{{ subcategoryCounts[sub.id] ?? 0 }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.catalog-filters {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
  padding: 1.15rem;
  border-radius: var(--radius-lg);
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  box-shadow: var(--shadow-card);
}

.filters-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.search-field {
  position: relative;
  flex: 1 1 300px;
  display: flex;
  align-items: center;
}

.search-field__icon {
  position: absolute;
  left: 1rem;
  color: var(--ink-muted);
  pointer-events: none;
}

.search-field__input {
  width: 100%;
  height: 46px;
  padding: 0 2.75rem 0 2.8rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--color-2);
  font-size: 0.92rem;
  transition:
    border-color 0.2s ease,
    background-color 0.2s ease,
    box-shadow 0.2s ease;
}

.search-field__input:focus {
  outline: none;
  background: var(--color-1);
  border-color: var(--color-4);
  box-shadow: 0 0 0 3px var(--color-3);
}

.search-field__input::placeholder {
  color: var(--ink-muted);
}

.search-field__input::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
}

.search-field__clear {
  position: absolute;
  right: 0.7rem;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-secondary);
  background: var(--bg-subtle);
  transition: background-color 0.15s ease;
}

.search-field__clear:hover {
  background: var(--color-3);
  color: var(--color-5);
}

.search-field__shortcut {
  position: absolute;
  right: 0.9rem;
  padding: 0.12rem 0.45rem;
  border-radius: 6px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--ink-muted);
  font-size: 0.72rem;
  font-weight: 600;
  pointer-events: none;
}

.sort-control {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.sort-control__label {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-secondary);
  white-space: nowrap;
}

.sort-control__wrapper {
  position: relative;
  display: flex;
  align-items: center;
}

.sort-control__select {
  height: 46px;
  padding: 0 2.2rem 0 1rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--color-2);
  font-size: 0.88rem;
  font-weight: 500;
  color: var(--ink-primary);
  cursor: pointer;
  appearance: none;
  -webkit-appearance: none;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease;
}

.sort-control__select:focus {
  outline: none;
  background: var(--color-1);
  border-color: var(--color-4);
  box-shadow: 0 0 0 3px var(--color-3);
}

.sort-control__chevron {
  position: absolute;
  right: 0.85rem;
  color: var(--ink-muted);
  pointer-events: none;
}

.filters-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.category-pills-scroll {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  overflow-x: auto;
  padding: 0.2rem 0.1rem 0.35rem;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  max-width: 100%;
}

.category-pills-scroll::-webkit-scrollbar {
  display: none;
}

.category-pill {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.48rem;
  padding: 0.46rem 0.85rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--color-2);
  color: var(--ink-secondary);
  font-size: 0.86rem;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease,
    color 0.2s ease,
    transform 0.15s ease;
}

.category-pill:hover {
  border-color: var(--color-4);
  color: var(--ink-primary);
  transform: translateY(-1px);
}

.category-pill:active {
  transform: scale(0.96);
}

.category-pill.is-active {
  background: var(--color-5);
  border-color: var(--color-5);
  color: var(--color-1);
}

.category-pill--offer {
  background: rgba(255, 214, 224, 0.55);
  border-color: var(--color-3);
  color: var(--color-5);
}

.category-pill--offer.is-active {
  background: var(--color-5);
  border-color: var(--color-5);
  color: var(--color-1);
}

.category-pill__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-4);
  transition: background-color 0.2s ease;
}

.category-pill__dot--all {
  background: var(--color-3);
}

.category-pill__dot--offer {
  background: #d9467a;
}

.category-pill.is-active .category-pill__dot {
  background: var(--color-3);
}

.category-pill__count {
  font-size: 0.76rem;
  opacity: 0.8;
}

.subcategories-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding-top: 0.65rem;
  border-top: 1px dashed var(--border-subtle);
}

.subcategories-row__label {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-muted);
  white-space: nowrap;
}

.sub-pill {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.34rem 0.78rem;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--ink-secondary);
  font-size: 0.8rem;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease,
    color 0.18s ease;
}

.sub-pill:hover {
  border-color: var(--color-4);
  color: var(--color-5);
}

.sub-pill.is-active {
  background: var(--color-3);
  border-color: var(--color-4);
  color: var(--color-5);
}

.results-meta {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  font-size: 0.84rem;
  color: var(--ink-secondary);
  flex-wrap: wrap;
}

.results-meta__reset {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--color-5);
  text-decoration: underline;
  text-underline-offset: 3px;
  transition: opacity 0.15s ease;
}

.results-meta__reset:hover {
  opacity: 0.72;
}

@media (max-width: 640px) {
  .catalog-filters {
    padding: 0.95rem;
    gap: 0.8rem;
  }

  .filters-top {
    flex-direction: column;
    align-items: stretch;
    gap: 0.65rem;
  }

  .search-field {
    width: 100%;
    flex: none;
  }

  .sort-control {
    width: 100%;
    justify-content: space-between;
  }

  .sort-control__wrapper {
    flex: 1;
  }

  .sort-control__select {
    width: 100%;
  }

  .search-field__shortcut {
    display: none;
  }

  .subcategories-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.35rem;
  }
}
</style>
