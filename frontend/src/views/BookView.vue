<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, err } from '../api';
import { DAY, fd, today } from '../labels';
import { useAuth } from '../stores/auth';
const route = useRoute(), router = useRouter(), auth = useAuth();
const depts = ref([]), dept = ref(null), days = ref([]), date = ref(''), doctors = ref([]), doc = ref(null), slots = ref([]), slot = ref(''), msg = ref(''), busy = ref(false);
const rid = computed(() => route.query.reschedule);
const selectedDept = computed(() => depts.value.find(d => d.id === dept.value));
const selectedDoctor = computed(() => doctors.value.find(d => d.id === doc.value));
const selectedSlot = computed(() => slots.value.find(s => s.start === slot.value));
onMounted(async () => { depts.value = (await api.get('/departments')).data; dept.value = depts.value[0]?.id; });
watch(dept, async d => {
  if (!d) return; date.value = ''; doc.value = null; slot.value = '';
  days.value = (await api.get('/availability/days', { params: { department_id: d, from: today(), days: 14 } })).data;
  date.value = days.value.find(x => x.status !== 'closed' && x.status !== 'full')?.date || '';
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
  <Card v-if="rid" class="reschedule-note"><AppIcon name="calendarPlus" :size="18" />กำลังเลื่อนคิว เลือกวัน แพทย์ และเวลาใหม่ แล้วกดยืนยัน<router-link class="btn sm" to="/my-queue">ยกเลิก</router-link></Card>
  <div class="booking-layout">
    <div class="booking-steps">
      <section class="booking-step-card">
        <h2><span class="step-number">1</span> เลือกประเภทคลินิก</h2>
        <div class="choice-grid">
          <button v-for="d in depts" :key="d.id" class="clinic-choice" :class="{ selected: dept === d.id }" @click="dept = d.id">
            <span class="clinic-choice-copy"><b>{{ d.name_th }}</b><small>ดูแลสุขภาพด้วยแพทย์ผู้เชี่ยวชาญ</small></span>
            <AppIcon :name="dept === d.id ? 'check' : 'hospital'" :size="18" />
          </button>
        </div>
      </section>
      <section class="booking-step-card" v-if="dept">
        <h2><span class="step-number">2</span> เลือกแพทย์ผู้ดูแล</h2>
        <p class="mu" v-if="date && !doctors.length">ไม่มีแพทย์ปฏิบัติงานในวันที่เลือก</p>
        <p class="mu" v-else-if="!date">เลือกวันเข้ารับบริการเพื่อดูแพทย์ที่เข้าเวร</p>
        <div class="choice-list" v-if="doctors.length">
          <button v-for="d in doctors" :key="d.id" class="doctor-choice" :class="{ selected: doc === d.id }" @click="doc = d.id">
            <span class="radio-dot" :class="{ checked: doc === d.id }"></span>
            <span class="doctor-copy"><b>{{ d.display_name }}</b><small>{{ d.specialty || selectedDept?.name_th }}</small></span>
            <Badge class="available">ว่าง</Badge>
          </button>
        </div>
      </section>
      <section class="booking-step-card">
        <h2><span class="step-number">3</span> เลือกวันและเวลา</h2>
        <div class="booking-date-grid">
          <button v-for="d in days" :key="d.date" class="date-choice" :class="{ selected: date === d.date }" :disabled="d.status === 'closed' || d.status === 'full'" @click="date = d.date">
            <span>{{ fd(d.date) }}</span><Badge :class="d.status">{{ DAY[d.status] }}</Badge><small>{{ d.status === 'closed' ? 'ปิดให้บริการ' : `เหลือ ${d.left} คิว` }}</small>
          </button>
        </div>
        <div class="slot-section" v-if="doc">
          <label>ช่วงเวลา</label>
          <div class="slot-grid">
            <button v-for="s in slots" :key="s.start" class="slot-choice" :class="{ selected: slot === s.start }" :disabled="!s.available" @click="slot = s.start">{{ s.start }}<small>{{ s.available ? 'ว่าง' : 'ไม่ว่าง' }}</small></button>
            <p class="mu" v-if="!slots.length">ไม่มีช่วงเวลาว่างในวันที่เลือก</p>
          </div>
        </div>
      </section>
      <p class="err" v-if="msg">{{ msg }}</p>
    </div>
    <aside class="booking-summary">
      <h2>สรุปรายการนัดหมาย</h2>
      <dl>
        <div><dt>คลินิก</dt><dd>{{ selectedDept?.name_th || 'เลือกคลินิก' }}</dd></div>
        <div><dt>แพทย์</dt><dd>{{ selectedDoctor?.display_name || 'เลือกแพทย์' }}</dd></div>
        <div><dt>วันที่</dt><dd>{{ date ? fd(date) : 'เลือกวัน' }}</dd></div>
        <div><dt>เวลา</dt><dd class="summary-time">{{ selectedSlot ? `${selectedSlot.start} น.` : 'เลือกเวลา' }}</dd></div>
      </dl>
      <p class="booking-hint"><AppIcon name="clipboard" :size="16" /> กรุณามาถึงก่อนเวลานัด 10 นาที เพื่อยืนยันตัวตนและตรวจวัดสัญญาณชีพเบื้องต้น</p>
      <Button variant="default" class="booking-submit" :disabled="!slot || busy" @click="confirm"><AppIcon name="check" :size="17" />{{ busy ? 'กำลังบันทึก...' : (rid ? 'ยืนยันการเลื่อนคิว' : 'ยืนยันการจองคิว') }}</Button>
    </aside>
  </div>
</template>
