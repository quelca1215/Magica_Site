import { createRouter, createWebHistory } from 'vue-router'
import CatalogView from '@/views/CatalogView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'catalog',
      component: CatalogView,
      meta: { layout: 'storefront' },
    },
    {
      path: '/p/:id',
      name: 'shared-product',
      component: CatalogView,
      meta: { layout: 'storefront' },
    },
    {
      path: '/pedido',
      name: 'shared-order',
      component: CatalogView,
      meta: { layout: 'storefront' },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { layout: 'admin' },
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('@/views/AdminView.vue'),
      meta: { layout: 'admin' },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
})

export default router
