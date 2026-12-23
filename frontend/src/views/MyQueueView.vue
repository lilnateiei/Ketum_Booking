<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import { ref, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { api, err } from '../api';
import { getSocket } from '../socket';
import { ST, fd, ft, today } from '../labels';
const router = useRouter(), list = ref([]), track = ref({}), msg = ref('');
const live = ['confirmed', 'checked_in', 'in_service'];
async function loadTrack(a) {
  try { track.value[a.id] = (await api.get(`/appointments/${a.id}/track`)).data; } catch { /* ignore */ }
  getSocket()?.emit('queue:watch', { date: a.appointment_date, department_id: a.department_id });
}
async function load() { list.value = (await api.get('/me/appointments')).data; list.value.filter(a => live.includes(a.status) && a.appointment_date === today()).forEach(loadTrack); }
async function cancel(a) { if (!confirm(`ยกเลิกคิว ${a.queue_label}?`)) return; msg.value = ''; try { await api.post(`/appointments/${a.id}/cancel`); await load(); } catch (e) { msg.value = err(e); } }
onMounted(() => { load(); getSocket()?.on('queue:update', load); getSocket()?.on('notification:new', load); });
onUnmounted(() => { getSocket()?.off('queue:update', load); getSocket()?.off('notification:new', load); });
</script>
<template>
  <p class="err" v-if="msg">{{ msg }}</p>
  <Card  v-if="!list.length"><h2>ยังไม่มีประวัติการจอง</h2><router-link class="btn" to="/book">จองคิว</router-link></Card>
  <Card  v-for="a in list" :key="a.id">
    <div class="row sp"><div><span class="big">{{ a.queue_label }}</span>
      <div class="mu">{{ fd(a.appointment_date) }} เวลา {{ ft(a.start_time) }} · {{ a.doctor_name }} ({{ a.department_name }})</div></div>
      <Badge  :class="a.status">{{ ST[a.status] }}</Badge></div>
    <div v-if="live.includes(a.status)" style="margin-top:10px">
      <div v-if="a.appointment_date===today() && track[a.id]" class="row" style="gap:24px">
        <div><div class="mu">คิวปัจจุบัน</div><b style="font-size:1.4rem">{{ track[a.id].current_queue }}</b></div>
        <div><div class="mu">คิวก่อนหน้า</div><b style="font-size:1.4rem">{{ track[a.id].ahead }} คิว</b></div>
        <div><div class="mu">รอโดยประมาณ</div><b style="font-size:1.4rem">{{ track[a.id].wait_minutes }} นาที</b></div>
        <span class="mu online"><span class="dot"></span> อัปเดตแบบเรียลไทม์</span></div>
      <p class="mu" v-else>ยังไม่ถึงวันนัด ระบบจะแสดงคิวปัจจุบันและเวลารอในวันที่นัด</p>
      <div class="row" v-if="a.status==='confirmed'"><Button @click="router.push({path:'/book',query:{reschedule:a.id}})">เลื่อนคิว</Button><Button variant="destructive"  @click="cancel(a)">ยกเลิกคิว</Button></div>
    </div>
  </Card>
</template>
