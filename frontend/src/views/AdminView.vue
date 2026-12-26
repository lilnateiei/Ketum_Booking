<script setup>
import Button from '@/components/ui/Button.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, computed, defineAsyncComponent, watch } from 'vue';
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
const tabIcons = { dashboard: 'dashboard', queue: 'clipboard', bookings: 'ticket', articles: 'file', doctors: 'user', users: 'users', settings: 'settings' };
const tab = ref(keys[0]), Cur = computed(() => all[tab.value][1]);
const emit = defineEmits(['page-meta']);
const subtitles = {
  dashboard: 'ภาพรวมจำนวนผู้รับบริการ รายงานสถิติคิว และจัดการข้อมูลคลินิก',
  queue: 'บริหารจัดการคิวหน้างานประจำวัน และเรียกคิวผู้รับบริการตามแผนก',
  bookings: 'ค้นหาและอัปเดตสถานะการจองคิวของผู้รับบริการทั้งหมด',
  articles: 'เผยแพร่บทความสุขภาพ ข่าวสาร ประกาศโรงพยาบาล และจัดการหมวดหมู่',
  doctors: 'จัดการข้อมูลแพทย์และตารางเวลาให้บริการของคลินิก',
  users: 'กำหนดสิทธิ์การเข้าถึง เพิ่มบัญชี และจัดการสถานะผู้ใช้',
  settings: 'ตั้งค่าพารามิเตอร์ระบบจองคิว แผนก วันหยุด และเวลาให้บริการ'
};
watch(tab, key => emit('page-meta', { title: role === 'doctor' ? 'คิวและงานของฉัน' : 'จัดการหลังบ้าน', subtitle: subtitles[key] }), { immediate: true });
</script>
<template>
  <div class="admin-tabs" role="tablist" aria-label="ส่วนจัดการระบบ"><Button v-for="k in keys" :key="k" class="admin-tab" :variant="(tab===k) ? 'default' : 'outline'" role="tab" :aria-selected="tab===k" @click="tab=k"><AppIcon :name="tabIcons[k]" :size="16" />{{ all[k][0] }}</Button></div>
  <component :is="Cur" :key="tab" />
</template>
