<script setup>
import Button from '@/components/ui/Button.vue';
import { ref, computed, defineAsyncComponent } from 'vue';
import { useAuth } from '../stores/auth';
const auth = useAuth(), role = auth.user.role;
const all = {
  dashboard: ['สรุปและรายงาน', defineAsyncComponent(() => import('./admin/AdminDashboard.vue'))],
  queue: ['คิวหน้างาน', defineAsyncComponent(() => import('./admin/AdminQueue.vue'))],
  bookings: ['รายการจอง', defineAsyncComponent(() => import('./admin/AdminBookings.vue'))],
  articles: ['บทความและข่าวสาร', defineAsyncComponent(() => import('./admin/AdminArticles.vue'))],
  doctors: ['แพทย์และตารางเวลา', defineAsyncComponent(() => import('./admin/AdminDoctors.vue'))],
  users: ['ผู้ใช้และสิทธิ์', defineAsyncComponent(() => import('./admin/AdminUsers.vue'))],
  settings: ['ตั้งค่าระบบ', defineAsyncComponent(() => import('./admin/AdminSettings.vue'))]
};
const keys = { doctor: ['queue'], staff: ['dashboard', 'queue', 'bookings', 'articles'], admin: Object.keys(all) }[role];
const tab = ref(keys[0]), Cur = computed(() => all[tab.value][1]);
</script>
<template>
  <div class="row" style="margin-bottom:12px"><Button v-for="k in keys" :key="k" :variant="(tab===k) ? 'default' : 'outline'" @click="tab=k">{{ all[k][0] }}</Button></div>
  <component :is="Cur" :key="tab" />
</template>
