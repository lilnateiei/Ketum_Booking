import { createRouter, createWebHistory } from 'vue-router';
import { useAuth } from './stores/auth';
const routes = [
  { path: '/login', component: () => import('./views/LoginView.vue'), meta: { public: true } },
  { path: '/articles', component: () => import('./views/ArticlesView.vue'), meta: { public: true } },
  { path: '/book', component: () => import('./views/BookView.vue'), meta: { roles: ['patient'] } },
  { path: '/my-queue', component: () => import('./views/MyQueueView.vue'), meta: { roles: ['patient'] } },
  { path: '/chat', component: () => import('./views/ChatView.vue') },
  { path: '/notifications', component: () => import('./views/NotificationsView.vue') },
  { path: '/profile', component: () => import('./views/ProfileView.vue') },
  { path: '/admin', component: () => import('./views/AdminView.vue'), meta: { roles: ['doctor', 'staff', 'admin'] } },
  { path: '/', redirect: () => { const u = useAuth().user; return !u ? '/login' : u.role === 'patient' ? '/book' : '/admin'; } },
  { path: '/:p(.*)*', redirect: '/' }
];
const router = createRouter({ history: createWebHistory(), routes });
router.beforeEach(to => {
  const { user } = useAuth();
  if (!to.meta.public && !user) return '/login';
  if (to.meta.roles && !to.meta.roles.includes(user?.role)) return '/';
});
export default router;
