<script setup>
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, reactive, onMounted } from 'vue';
import { api, err } from '../../api';
import { ST, fd, ft } from '../../labels';
const rows = ref([]), depts = ref([]), msg = ref(''), f = reactive({ from: '', to: '', department_id: '', status: '', q: '' });
async function load() { try { rows.value = (await api.get('/admin/appointments', { params: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) })).data; } catch (e) { msg.value = err(e); } }
async function setStatus(r, status) { try { await api.patch(`/appointments/${r.id}/status`, { status }); r.status = status; } catch (e) { msg.value = err(e); load(); } }
onMounted(async () => { depts.value = (await api.get('/departments')).data; load(); });
</script>
<template>
  <Card><h2>จัดการรายการจองและสถานะคิว</h2>
    <div class="row"><Input class="grow" v-model="f.q" placeholder="ค้นหาชื่อ/อีเมล" /><Input type="date" v-model="f.from" style="width:auto" /><Input type="date" v-model="f.to" style="width:auto" />
      <select style="width:auto" v-model="f.department_id"><option value="">ทุกแผนก</option><option v-for="d in depts" :key="d.id" :value="d.id">{{ d.name_th }}</option></select>
      <select style="width:auto" v-model="f.status"><option value="">ทุกสถานะ</option><option v-for="(v,k) in ST" :key="k" :value="k">{{ v }}</option></select><Button variant="default" @click="load"><AppIcon name="search" :size="15" />ค้นหา</Button></div>
    <p class="err" v-if="msg">{{ msg }}</p>
    <div class="tbl" style="margin-top:10px"><table><tr><th>คิว</th><th>วันที่</th><th>เวลา</th><th>ผู้ใช้บริการ</th><th>แพทย์</th><th>สถานะ</th></tr>
      <tr v-for="r in rows" :key="r.id"><td>{{ r.queue_label }}</td><td>{{ fd(r.appointment_date) }}</td><td>{{ ft(r.start_time) }}</td><td>{{ r.patient_name }}</td><td>{{ r.doctor_name || 'รอแพทย์รับคิว' }}</td>
        <td><select :value="r.status" @change="setStatus(r,$event.target.value)" :disabled="r.status==='rescheduled'"><option v-for="(v,k) in ST" :key="k" :value="k" :disabled="k==='rescheduled'">{{ v }}</option></select></td></tr></table></div></Card>
</template>
