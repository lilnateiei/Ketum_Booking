<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, reactive, onMounted } from 'vue';
import { api, err } from '../../api';
import { WK, fd } from '../../labels';
const set = reactive({ default_max_queue: 24, near_full_ratio: 0.25, cancel_before_hours: 2 }), hours = ref([]), depts = ref([]), closed = ref([]), limits = ref([]), msg = ref('');
const nc = reactive({ closed_date: '', department_id: '', reason: '' }), nl = reactive({ limit_date: '', department_id: null, max_queue: 20 });
const say = m => { msg.value = m; };
async function load() { closed.value = (await api.get('/admin/closed-days')).data; limits.value = (await api.get('/admin/daily-limits')).data; }
async function wrap(fn, ok) { try { await fn(); say(ok); } catch (e) { say(err(e)); } }
const saveSet = () => wrap(() => api.put('/admin/settings', set), 'บันทึกการตั้งค่าแล้ว');
const saveHours = () => wrap(() => api.put('/admin/chat-hours', { hours: hours.value.map(h => ({ ...h, open_time: h.open_time.slice(0, 5), close_time: h.close_time.slice(0, 5) })) }), 'บันทึกเวลาแชทแล้ว');
const addClosed = () => wrap(async () => { await api.post('/admin/closed-days', { ...nc, department_id: nc.department_id || null }); nc.closed_date = nc.reason = ''; await load(); }, 'เพิ่มวันหยุดแล้ว');
const addLimit = () => wrap(async () => { await api.put('/admin/daily-limits', nl); await load(); }, 'บันทึกจำนวนคิวสูงสุดแล้ว');
const saveDept = d => wrap(() => api.put(`/admin/departments/${d.id}`, { name_th: d.name_th, avg_service_minutes: +d.avg_service_minutes }), 'บันทึกแผนกแล้ว');
onMounted(async () => { Object.assign(set, (await api.get('/admin/settings')).data); hours.value = (await api.get('/admin/chat-hours')).data; depts.value = (await api.get('/departments')).data; nl.department_id = depts.value[0]?.id; load(); });
</script>
<template>
  <p class="mu" v-if="msg" role="status">{{ msg }}</p>
  <Card><h2 class="icon-heading"><AppIcon name="settings" :size="18" />ค่าเริ่มต้นของระบบจองคิว</h2><div class="row"><div><label>จำนวนคิวสูงสุดต่อวัน (ต่อแผนก)</label><Input type="number" v-model="set.default_max_queue" /></div>
    <div><label>สัดส่วน “ใกล้เต็ม” (0.25 = เหลือ ≤ 25%)</label><Input type="number" step="0.05" v-model="set.near_full_ratio" /></div><div><label>เลื่อน/ยกเลิกล่วงหน้า (ชม.)</label><Input type="number" v-model="set.cancel_before_hours" /></div></div>
    <Button variant="default" style="margin-top:8px" @click="saveSet"><AppIcon name="check" :size="15" />บันทึก</Button></Card>
  <Card><h2 class="icon-heading"><AppIcon name="hospital" :size="18" />แผนก</h2><div class="row" v-for="d in depts" :key="d.id" style="margin-bottom:6px"><Input class="grow" v-model="d.name_th" /><Input type="number" v-model="d.avg_service_minutes" style="width:90px" /><span class="mu">นาที/คิว (ใช้คำนวณเวลารอ)</span><Button size="sm" @click="saveDept(d)"><AppIcon name="check" :size="14" />บันทึก</Button></div></Card>
  <Card><h2 class="icon-heading"><AppIcon name="calendarPlus" :size="18" />จำนวนคิวสูงสุดรายวัน (กำหนดเฉพาะวัน)</h2><div class="row"><Input type="date" v-model="nl.limit_date" style="width:auto" /><select style="width:auto" v-model="nl.department_id"><option v-for="d in depts" :key="d.id" :value="d.id">{{ d.name_th }}</option></select>
    <Input type="number" v-model="nl.max_queue" style="width:90px" /><Button :disabled="!nl.limit_date" @click="addLimit">บันทึก</Button></div>
    <div class="row" style="margin-top:8px"><Badge  v-for="l in limits" :key="l.id">{{ fd(l.limit_date) }} · {{ l.department_name }} · {{ l.max_queue }} คิว <a href="#" @click.prevent="api.delete(`/admin/daily-limits/${l.id}`).then(load)" aria-label="ลบ">✕</a></Badge></div></Card>
  <Card><h2 class="icon-heading"><AppIcon name="calendarPlus" :size="18" />วันหยุด / วันปิดให้บริการ</h2><div class="row"><Input type="date" v-model="nc.closed_date" style="width:auto" /><select style="width:auto" v-model="nc.department_id"><option value="">ทั้งโรงพยาบาล</option><option v-for="d in depts" :key="d.id" :value="d.id">{{ d.name_th }}</option></select>
    <Input class="grow" v-model="nc.reason" placeholder="เหตุผล" /><Button :disabled="!nc.closed_date" @click="addClosed">เพิ่ม</Button></div>
    <div class="row" style="margin-top:8px"><Badge  v-for="c in closed" :key="c.id">{{ fd(c.closed_date) }} · {{ c.department_name || 'ทั้งโรงพยาบาล' }} {{ c.reason }} <a href="#" @click.prevent="api.delete(`/admin/closed-days/${c.id}`).then(load)" aria-label="ลบ">✕</a></Badge></div></Card>
  <Card><h2 class="icon-heading"><AppIcon name="message" :size="18" />เวลาเปิด-ปิดให้บริการแชท</h2><div class="row" v-for="h in hours" :key="h.weekday" style="margin-bottom:6px"><span style="width:90px">{{ WK[h.weekday] }}</span>
    <input type="time" :value="h.open_time.slice(0,5)" @input="h.open_time=$event.target.value" style="width:auto"><input type="time" :value="h.close_time.slice(0,5)" @input="h.close_time=$event.target.value" style="width:auto">
    <label style="margin:0"><input type="checkbox" v-model="h.is_open" :true-value="1" :false-value="0"> เปิด</label></div><Button variant="default"  @click="saveHours">บันทึกเวลาแชท</Button></Card>
</template>
