<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { api, err } from '../api';
import { getSocket } from '../socket';
import { ST, fd, ft, today } from '../labels';
const router = useRouter(), list = ref([]), track = ref({}), msg = ref('');
const live = ['confirmed', 'checked_in', 'in_service'];
const upcoming = computed(() => list.value.filter(a => live.includes(a.status)));
const history = computed(() => list.value.filter(a => !live.includes(a.status)));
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
  <Card v-if="!list.length" class="empty-queue"><span class="empty-icon"><AppIcon name="ticket" :size="20" /></span><h2>ยังไม่มีประวัติการจอง</h2><p class="mu">เลือกวันและเวลาที่สะดวกเพื่อจองคิวเข้ารับบริการ</p><router-link class="btn" to="/book"><AppIcon name="calendarPlus" :size="16" />จองคิวใหม่</router-link></Card>
  <section class="queue-section" v-if="upcoming.length">
    <div class="section-title-row"><h2>นัดหมายที่กำลังจะมาถึง</h2><span class="mu">{{ upcoming.length }} รายการ</span></div>
    <article class="queue-card" v-for="a in upcoming" :key="a.id">
      <div class="queue-card-main">
        <div class="queue-number-box"><small>รหัสคิว</small><b>{{ a.queue_label }}</b></div>
        <div class="queue-clinic"><div class="queue-clinic-title"><b>{{ a.department_name }}</b><Badge :class="a.doctor_id ? a.status : 'pending-doctor'">{{ a.doctor_id ? ST[a.status] : 'รอแพทย์รับคิว' }}</Badge></div><p>{{ a.doctor_name || 'กำลังรอแพทย์รับคิว' }}</p></div>
        <div class="queue-date"><b>{{ fd(a.appointment_date) }}</b><span>{{ ft(a.start_time) }} น.</span></div>
      </div>
      <div class="queue-live" v-if="a.appointment_date === today() && track[a.id]">
        <div><small>คิวปัจจุบัน</small><b>{{ track[a.id].current_queue || '—' }}</b></div><div><small>คิวก่อนหน้า</small><b>{{ track[a.id].ahead }} คิว</b></div><div><small>รอโดยประมาณ</small><b>{{ track[a.id].wait_minutes }} นาที</b></div><span class="live-indicator"><span class="dot"></span> อัปเดตแบบเรียลไทม์</span>
      </div>
      <p class="queue-note" v-else><AppIcon name="clipboard" :size="15" /> ระบบจะแสดงคิวปัจจุบันและเวลารอในวันที่นัดหมาย</p>
      <div class="queue-actions" v-if="a.status === 'confirmed'"><Button @click="router.push({path:'/book',query:{reschedule:a.id}})"><AppIcon name="calendarPlus" :size="15" />เลื่อนคิว</Button><Button variant="destructive" @click="cancel(a)"><AppIcon name="x" :size="15" />ยกเลิกคิว</Button></div>
    </article>
  </section>
  <section class="queue-section" v-if="history.length">
    <div class="section-title-row"><h2>ประวัติย้อนหลัง</h2><span class="mu">{{ history.length }} รายการ</span></div>
    <article class="queue-history-row" v-for="a in history" :key="a.id"><div class="queue-history-label">{{ a.queue_label }}</div><div class="queue-history-copy"><b>{{ a.department_name }}</b><span>{{ fd(a.appointment_date) }} · {{ ft(a.start_time) }} น. · {{ a.doctor_name || '—' }}</span></div><Badge :class="a.status">{{ ST[a.status] }}</Badge></article>
  </section>
</template>
