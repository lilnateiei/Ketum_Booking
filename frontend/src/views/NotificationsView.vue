<script setup>
import Card from '@/components/ui/Card.vue';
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
    <div class="row"><label style="margin:0"><input type="checkbox" checked disabled> เว็บไซต์ (เปิดเสมอ)</label>
      <label style="margin:0"><input type="checkbox" v-model="prefs.email" @change="savePref"> Email</label>
      <label style="margin:0"><input type="checkbox" v-model="prefs.line" @change="savePref"> LINE</label></div>
    <p class="mu">การแจ้งเตือนทาง LINE ต้องกรอก LINE User ID ในหน้า “บัญชีของฉัน”</p></Card>
  <Card><h2>ประวัติการแจ้งเตือน</h2><p class="mu" v-if="!items.length">ยังไม่มีการแจ้งเตือน</p>
    <table v-else><tr v-for="n in items" :key="n.id"><td><b>{{ n.title }}</b><br>{{ n.body }}</td><td class="mu">{{ fdt(n.created_at) }}<br>{{ n.channels }}</td></tr></table></Card>
</template>
