<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, err } from '../api';
import { DAY, fd, today } from '../labels';
import { useAuth } from '../stores/auth';
const route = useRoute(), router = useRouter(), auth = useAuth();
const depts = ref([]), dept = ref(null), days = ref([]), date = ref(''), doctors = ref([]), doc = ref(null), slots = ref([]), slot = ref(''), msg = ref(''), busy = ref(false);
const rid = computed(() => route.query.reschedule);
onMounted(async () => { depts.value = (await api.get('/departments')).data; dept.value = depts.value[0]?.id; });
watch(dept, async d => {
  if (!d) return; date.value = ''; doc.value = null; slot.value = '';
  days.value = (await api.get('/availability/days', { params: { department_id: d, from: today(), days: 14 } })).data;
});
watch(date, async d => {
  doc.value = null; slot.value = ''; slots.value = []; if (!d) return;
  doctors.value = (await api.get('/doctors', { params: { department_id: dept.value, date: d } })).data;
});
async function loadSlots() { slot.value = ''; slots.value = []; if (date.value && doc.value) slots.value = (await api.get('/availability/slots', { params: { date: date.value, doctor_id: doc.value } })).data; }
watch(doc, loadSlots);
async function confirm() {
  busy.value = true; msg.value = '';
  try {
    const body = { doctor_id: doc.value, date: date.value, start_time: slot.value };
    if (rid.value) await api.post(`/appointments/${rid.value}/reschedule`, body); else await api.post('/appointments', body);
    auth.say(rid.value ? 'เลื่อนคิวเรียบร้อยแล้ว' : 'จองคิวสำเร็จ'); router.push('/my-queue');
  } catch (e) { msg.value = err(e); if (e.response?.status === 409) { await loadSlots(); } } finally { busy.value = false; }
}
</script>
<template>
  <Card  v-if="rid" style="border-color:var(--wa)">กำลังเลื่อนคิว เลือกวัน แพทย์ และเวลาใหม่ แล้วกดยืนยัน <router-link class="btn sm" to="/my-queue">ยกเลิกการเลื่อน</router-link></Card>
  <Card><h2>1. เลือกแผนก</h2>
    <div class="row"><Button v-for="d in depts" :key="d.id" :variant="(dept===d.id) ? 'default' : 'outline'" @click="dept=d.id">{{ d.name_th }}</Button></div></Card>
  <Card  v-if="dept"><h2>2. เลือกวันที่</h2>
    <div class="grid"><button v-for="d in days" :key="d.date" class="day" :class="{sel:date===d.date}" :disabled="d.status==='closed'||d.status==='full'" @click="date=d.date">
      <b>{{ fd(d.date) }}</b><Badge  :class="d.status">{{ DAY[d.status] }}</Badge>
      <span class="mu" style="display:block">{{ d.status==='closed' ? 'ไม่เปิดให้บริการ' : `เหลือ ${d.left} คิว` }}</span></button></div></Card>
  <Card  v-if="date"><h2>3. เลือกแพทย์</h2>
    <p class="mu" v-if="!doctors.length">ไม่มีแพทย์ปฏิบัติงานในวันนี้</p>
    <div class="grid"><button v-for="d in doctors" :key="d.id" class="day" :class="[{sel:doc===d.id}]" @click="doc=d.id"><b>{{ d.display_name }}</b><span class="mu">{{ d.specialty }}</span></button></div></Card>
  <Card  v-if="doc"><h2>4. เลือกช่วงเวลา</h2>
    <div class="grid"><Button v-for="s in slots" :key="s.start" :variant="(slot===s.start) ? 'default' : 'outline'" :disabled="!s.available" @click="slot=s.start">{{ s.start }}–{{ s.end }}<br><span class="mu" style="color:inherit">{{ s.available ? 'ว่าง' : 'ไม่ว่าง' }}</span></Button></div>
    <p class="err" v-if="msg">{{ msg }}</p>
    <Button variant="default"  style="margin-top:10px" :disabled="!slot||busy" @click="confirm">{{ rid ? 'ยืนยันการเลื่อนคิว' : 'ยืนยันการจองคิว' }}</Button></Card>
</template>
