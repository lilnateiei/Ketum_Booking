<script setup>
import Button from '@/components/ui/Button.vue';
import { onMounted, watch, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from './stores/auth';
import { api } from './api';
import { connectSocket } from './socket';
import { ROLE } from './labels';
const auth = useAuth(), route = useRoute(), router = useRouter();
const links = computed(() => {
  const r = auth.user?.role, l = [];
  if (r === 'patient') l.push(['/book', 'จองคิว'], ['/my-queue', 'คิวของฉัน']);
  if (r === 'doctor') l.push(['/admin', 'คิวและงานของฉัน']);
  if (r === 'staff' || r === 'admin') l.push(['/admin', 'จัดการหลังบ้าน']);
  if (auth.user) l.push(['/chat', 'แชท'], ['/notifications', 'แจ้งเตือน']);
  l.push(['/articles', 'ความรู้สุขภาพ']); if (auth.user) l.push(['/profile', 'บัญชีของฉัน']);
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
</script>
<template>
  <header class="topbar"><div>
    <div class="brand">
      <svg class="cross" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z"/></svg>
      <h1>โรงพยาบาลเกตุม<small>จองคิวนวดแผนไทยและแผนจีน</small></h1>
    </div>
    <div class="row" v-if="auth.user"><span class="mu">{{ auth.user.full_name }} ({{ ROLE[auth.user.role] }})</span><Button size="sm" @click="out">ออกจากระบบ</Button></div>
    <router-link v-else class="btn" to="/login">เข้าสู่ระบบ</router-link>
  </div></header>
  <div class="wrap">
    <nav class="menu">
      <router-link v-for="l in links" :key="l[0]" :to="l[0]" >{{ l[1] }}
        <span class="badge" v-if="l[0]==='/notifications'&&auth.unread">{{ auth.unread }}</span>
        <span class="badge" v-if="l[0]==='/chat'&&auth.chatNew">{{ auth.chatNew }}</span></router-link>
    </nav>
    <router-view />
    <div class="toast" v-if="auth.toast" role="status">{{ auth.toast }}</div>
  </div>
</template>
