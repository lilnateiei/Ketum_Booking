<script setup>
import Button from '@/components/ui/Button.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { onMounted, watch, computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from './stores/auth';
import { api } from './api';
import { connectSocket } from './socket';
import { ROLE } from './labels';
const auth = useAuth(), route = useRoute(), router = useRouter();
const viewMeta = ref(null);
const pageTitle = computed(() => ({
  '/login': 'เข้าสู่ระบบ', '/articles': 'ความรู้สุขภาพ', '/book': 'จองคิวเข้ารับบริการ',
  '/my-queue': 'คิวของฉัน', '/chat': auth.user?.role === 'patient' ? 'แชทกับแพทย์' : 'แชทกับผู้รับบริการ', '/notifications': 'แจ้งเตือน',
  '/profile': 'บัญชีของฉัน', '/admin': viewMeta.value?.title || (auth.user?.role === 'doctor' ? 'คิวและงานของฉัน' : 'จัดการหลังบ้าน')
}[route.path] || 'โรงพยาบาลเกตุม'));
const pageSubtitle = computed(() => ({
  '/login': 'จองคิวและติดตามการดูแลสุขภาพจากโรงพยาบาลเกตุม',
  '/articles': 'บทความแนะนำการดูแลสุขภาพจากคลินิกแพทย์แผนไทยและแผนจีน และประกาศจากโรงพยาบาล',
  '/book': 'เลือกคลินิก แพทย์ผู้ดูแล และช่วงเวลาที่สะดวก เปิดให้บริการวันจันทร์–เสาร์',
  '/my-queue': 'ตรวจสอบสถานะใบนัดตรวจ เวลาเข้ารับบริการ และประวัติคิวย้อนหลังของคุณ',
  '/chat': auth.user?.role === 'patient' ? 'ปรึกษาอาการเบื้องต้นหรือสอบถามข้อมูลก่อนเข้ารับบริการ' : 'ตอบคำถามและให้คำแนะนำการดูแลเบื้องต้นแก่ผู้รับบริการ',
  '/notifications': 'ตั้งค่าช่องทางการแจ้งเตือนและติดตามการนัดหมายหรือข้อความจากคลินิก',
  '/profile': 'จัดการข้อมูลส่วนตัว ช่องทางติดต่อ รหัสผ่าน และประวัติการจองคิว',
  '/admin': viewMeta.value?.subtitle || 'จัดการคิว รายการจอง และข้อมูลโรงพยาบาลตามสิทธิ์ของคุณ'
}[route.path] || 'ระบบนัดหมายและดูแลสุขภาพ'));
const links = computed(() => {
  const r = auth.user?.role, l = [];
  if (r === 'patient') l.push({ path: '/book', label: 'จองคิว', icon: 'calendarPlus' }, { path: '/my-queue', label: 'คิวของฉัน', icon: 'ticket' });
  if (r === 'doctor') l.push({ path: '/admin', label: 'คิวและงานของฉัน', icon: 'clipboard' });
  if (r === 'staff' || r === 'admin') l.push({ path: '/admin', label: 'จัดการหลังบ้าน', icon: 'dashboard' });
  if (auth.user) l.push({ path: '/chat', label: r === 'patient' ? 'แชทกับแพทย์' : 'แชท', icon: 'message' }, { path: '/notifications', label: 'แจ้งเตือน', icon: 'bell' });
  l.push({ path: '/articles', label: 'ความรู้สุขภาพ', icon: 'book' });
  if (auth.user) l.push({ path: '/profile', label: 'บัญชีของฉัน', icon: 'user' });
  return l;
});
function listen() {
  const s = connectSocket(); if (!s || s._bound) return; s._bound = true;
  s.on('notification:new', n => { auth.unread++; auth.say(n.title); });
  s.on('chat:message', m => { if (m.sender_id !== auth.user?.id && route.path !== '/chat') auth.chatNew++; });
}
async function init() {
  if (!auth.user) return; listen();
  try { auth.unread = (await api.get('/me/notifications')).data.unread; } catch { /* ignore */ }
}
onMounted(init); watch(() => auth.user, init);
async function out() { await auth.logout(); router.push('/login'); }
function setViewMeta(meta) { viewMeta.value = meta; }
</script>
<template>
  <div class="app-shell">
    <aside class="app-sidebar">
      <router-link class="app-brand" to="/">
        <span class="brand-mark"><AppIcon name="hospital" :size="21" :stroke-width="2.2" /></span>
        <span><strong>โรงพยาบาลเกตุม</strong><small>ระบบนัดหมายและดูแลสุขภาพ</small></span>
      </router-link>
      <nav class="side-menu" aria-label="เมนูหลัก">
        <router-link v-for="l in links" :key="l.path" :to="l.path" class="side-link">
          <AppIcon :name="l.icon" class="side-icon" />
          <span class="side-link-label">{{ l.label }}</span>
          <span class="side-count" v-if="l.path === '/notifications' && auth.unread">{{ auth.unread }}</span>
          <span class="side-count" v-if="l.path === '/chat' && auth.chatNew">{{ auth.chatNew }}</span>
        </router-link>
      </nav>
      <div class="side-account" v-if="auth.user">
        <div class="account-avatar">{{ auth.user.full_name?.slice(0, 1) || 'ผ' }}</div>
        <div class="account-copy"><strong>{{ auth.user.full_name }}</strong><small>{{ ROLE[auth.user.role] }}</small></div>
        <Button size="sm" variant="outline" @click="out"><AppIcon name="logout" :size="15" />ออกจากระบบ</Button>
      </div>
      <div class="side-account guest-account" v-else>
        <span class="guest-note">เข้าสู่ระบบเพื่อจองคิวและติดตามการนัดหมาย</span>
        <router-link class="btn" to="/login">เข้าสู่ระบบ</router-link>
      </div>
    </aside>
    <main class="app-main">
      <header class="page-topbar">
        <div class="page-heading"><h1>{{ pageTitle }}</h1><p>{{ pageSubtitle }}</p></div>
        <div class="topbar-actions" v-if="auth.user"><div class="topbar-user"><span class="topbar-dot"></span>{{ ROLE[auth.user.role] }}</div><Button class="mobile-logout" size="sm" variant="outline" @click="out"><AppIcon name="logout" :size="15" />ออก</Button></div>
      </header>
      <section class="page-content"><router-view v-slot="{ Component }"><component v-if="route.path === '/admin'" :is="Component" @page-meta="setViewMeta" /><component v-else :is="Component" /></router-view></section>
    </main>
    <div class="toast" v-if="auth.toast" role="status">{{ auth.toast }}</div>
  </div>
</template>

