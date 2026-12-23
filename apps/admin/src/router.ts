import { createRouter, createWebHistory } from 'vue-router';
import DocumentsPage from './pages/DocumentsPage.vue';

// Không dùng đường dẫn bắt đầu bằng /admin: phần đó thuộc về API.
export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: DocumentsPage },
    { path: '/tai-lieu/:id', name: 'document', component: () => import('./pages/DocumentPage.vue'), props: true },
    { path: '/truong-va-nguon', component: () => import('./pages/CatalogPage.vue') },
    { path: '/lan-chay', component: () => import('./pages/RunsPage.vue') },
    { path: '/:path(.*)*', redirect: '/' },
  ],
});
