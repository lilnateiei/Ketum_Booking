<script setup>
import Card from '@/components/ui/Card.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, onMounted } from 'vue';
import { api } from '../api';
import { useAuth } from '../stores/auth';
import { fdt } from '../labels';
const auth = useAuth(), items = ref([]), prefs = ref({ web: true, email: true, line: false });
async function load() { items.value = (await api.get('/me/notifications')).data.items; }
onMounted(async () => { prefs.value = (await api.get('/me/prefs')).data; await load(); await api.post('/me/notifications/read'); auth.unread = 0; });
const savePref = () => api.put('/me/prefs', { email: prefs.value.email, line: prefs.value.line });
</script>
<template>
  <Card><h2>ช่องทางการแจ้งเตือน</h2>
    <div class="notification-options">
      <label class="notification-option enabled"><span class="notification-option-copy"><b>เว็บไซต์</b><small>เปิดใช้งานเสมอ</small></span><span class="fixed-toggle">เปิด</span></label>
      <label class="notification-option"><span class="notification-option-copy"><b>Email</b><small>แจ้งเตือนทางอีเมล</small></span><input type="checkbox" v-model="prefs.email" @change="savePref"></label>
      <label class="notification-option"><span class="notification-option-copy"><b>LINE</b><small>รับข้อความผ่าน LINE</small></span><input type="checkbox" v-model="prefs.line" @change="savePref"></label>
    </div>
    <p class="mu">การแจ้งเตือนทาง LINE ต้องกรอก LINE User ID ในหน้า “บัญชีของฉัน”</p></Card>
  <Card class="notification-history-card"><div class="row sp notification-history-heading"><h2>ประวัติการแจ้งเตือน</h2><span class="mu">{{ items.length }} รายการ</span></div>
    <p class="mu" v-if="!items.length">ยังไม่มีการแจ้งเตือน</p>
    <div v-else class="notification-history">
      <article v-for="n in items" :key="n.id" class="notification-entry">
        <span class="notification-entry-icon"><AppIcon :name="n.title?.includes('แชท') || n.title?.includes('ข้อความ') ? 'message' : 'calendarPlus'" :size="17" /></span>
        <div class="notification-entry-copy"><b>{{ n.title }}</b><p>{{ n.body }}</p></div>
        <div class="notification-entry-meta">{{ fdt(n.created_at) }}<small>{{ n.channels }}</small></div>
      </article>
    </div>
  </Card>
</template>
