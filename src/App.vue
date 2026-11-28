<script setup lang="ts">
import { computed } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppFooter from '@/components/AppFooter.vue'
import AppHeader from '@/components/AppHeader.vue'
import CartDrawer from '@/components/CartDrawer.vue'
import CartToast from '@/components/CartToast.vue'
import MobileBottomBar from '@/components/MobileBottomBar.vue'

const route = useRoute()
const isStorefront = computed(() => route.meta.layout !== 'admin')
</script>

<template>
  <AppHeader v-if="isStorefront" />
  <main class="app-main">
    <RouterView />
  </main>
  <AppFooter v-if="isStorefront" />
  <MobileBottomBar v-if="isStorefront" />
  <CartDrawer v-if="isStorefront" />
  <CartToast v-if="isStorefront" />
</template>

<style scoped>
.app-main {
  flex: 1;
}
</style>
