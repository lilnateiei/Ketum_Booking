<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import { ref, onMounted } from 'vue';
import { api, err } from '../../api';
import { WK, fd } from '../../labels';
const docs = ref([]), depts = ref([]), sel = ref(null), sch = ref([]), leaves = ref([]), msg = ref(''), lv = ref({ leave_date: '', reason: '' });
const load = async () => { docs.value = (await api.get('/admin/doctors')).data; };
async function pick(d) { sel.value = d; const r = (await api.get(`/admin/doctors/${d.id}/schedules`)).data; sch.value = r.schedules.map(s => ({ ...s, start_time: s.start_time.slice(0, 5), end_time: s.end_time.slice(0, 5) })); leaves.value = r.leaves; }
async function saveDoc() { msg.value = ''; try { const d = sel.value; await api.put(`/admin/doctors/${d.id}`, { display_name: d.display_name, specialty: d.specialty, license_no: d.license_no, department_id: d.department_id, is_active: !!d.is_active }); msg.value = 'บันทึกข้อมูลแพทย์แล้ว'; load(); } catch (e) { msg.value = err(e); } }
async function saveSch() { msg.value = ''; try { await api.put(`/admin/doctors/${sel.value.id}/schedules`, { schedules: sch.value.map(s => ({ ...s, max_queue: s.max_queue ? +s.max_queue : null, weekday: +s.weekday, slot_minutes: +s.slot_minutes })) }); msg.value = 'บันทึกตารางเวลาแล้ว'; } catch (e) { msg.value = err(e); } }
const addRow = () => sch.value.push({ weekday: 1, start_time: '09:00', end_time: '12:00', slot_minutes: 60, max_queue: null });
async function addLeave() { try { await api.post(`/admin/doctors/${sel.value.id}/leaves`, lv.value); lv.value = { leave_date: '', reason: '' }; pick(sel.value); } catch (e) { msg.value = err(e); } }
async function delLeave(l) { await api.delete(`/admin/leaves/${l.id}`); pick(sel.value); }
onMounted(async () => { depts.value = (await api.get('/departments')).data; load(); });
</script>
<template>
  <div class="two"><Card class="list"><h2>แพทย์</h2><Button v-for="d in docs" :key="d.id" :variant="(sel?.id===d.id) ? 'default' : 'outline'" @click="pick(d)">{{ d.display_name }}<br><span class="mu" style="color:inherit">{{ d.department_name }}{{ d.is_active ? '' : ' · ปิดใช้งาน' }}</span></Button>
    <p class="mu">เพิ่มแพทย์ใหม่ได้ที่แท็บ “ผู้ใช้และสิทธิ์”</p></Card>
    <Card  v-if="sel"><h2>ข้อมูลแพทย์</h2><label>ชื่อที่แสดง</label><Input v-model="sel.display_name" /><label>ความเชี่ยวชาญ</label><Input v-model="sel.specialty" /><label>เลขใบประกอบวิชาชีพ</label><Input v-model="sel.license_no" />
      <label>แผนก</label><select v-model="sel.department_id"><option v-for="d in depts" :key="d.id" :value="d.id">{{ d.name_th }}</option></select><label><input type="checkbox" v-model="sel.is_active" :true-value="1" :false-value="0"> เปิดใช้งาน</label>
      <Button variant="default"  style="margin-top:8px" @click="saveDoc">บันทึกข้อมูลแพทย์</Button>
      <h3>ตารางเวลาปฏิบัติงาน (ประจำสัปดาห์)</h3>
      <div class="row" v-for="(s,i) in sch" :key="i" style="margin-bottom:6px"><select style="width:auto" v-model="s.weekday"><option v-for="(w,k) in WK" :key="k" :value="k">{{ w }}</option></select>
        <Input type="time" v-model="s.start_time" style="width:auto" /><Input type="time" v-model="s.end_time" style="width:auto" /><Input type="number" v-model="s.slot_minutes" style="width:80px" title="นาที/คิว" /><span class="mu">นาที/คิว</span>
        <Input type="number" v-model="s.max_queue" style="width:90px" placeholder="คิวสูงสุด" /><Button size="sm" variant="destructive"  @click="sch.splice(i,1)">ลบ</Button></div>
      <div class="row"><Button @click="addRow">+ เพิ่มช่วงเวลา</Button><Button variant="default"  @click="saveSch">บันทึกตารางเวลา</Button></div>
      <h3>วันลา / ไม่เข้าเวร</h3><div class="row"><Input type="date" v-model="lv.leave_date" style="width:auto" /><Input class="grow" v-model="lv.reason" placeholder="เหตุผล" /><Button :disabled="!lv.leave_date" @click="addLeave">เพิ่ม</Button></div>
      <div class="row" style="margin-top:6px"><Badge  v-for="l in leaves" :key="l.id">{{ fd(l.leave_date) }} <a href="#" @click.prevent="delLeave(l)" aria-label="ลบ">✕</a></Badge></div>
      <p class="mu" v-if="msg">{{ msg }}</p></Card></div>
</template>
