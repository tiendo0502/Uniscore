import { nextTick } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import SearchPage from './pages/SearchPage.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'search', component: SearchPage },
    { path: '/truong', name: 'universities', component: () => import('./pages/UniversitiesPage.vue') },
    { path: '/truong/:slug', name: 'university', component: () => import('./pages/UniversityPage.vue'), props: true },
    { path: '/chuong-trinh/:id', name: 'program', component: () => import('./pages/ProgramPage.vue'), props: true },
    { path: '/:path(.*)*', component: () => import('./pages/NotFoundPage.vue') },
  ],
  scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? undefined : { top: 0 }),
});

// Người dùng trình đọc màn hình cần được đưa đến nội dung mới khi đổi trang.
router.afterEach(async (to, from) => {
  if (!from.matched.length || to.path === from.path) return;
  await nextTick();
  document.getElementById('content')?.focus({ preventScroll: true });
});
