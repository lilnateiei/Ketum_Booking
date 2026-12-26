<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, onMounted, onUnmounted, watch } from 'vue';
import { api, err } from '../../api';
import { getSocket } from '../../socket';
import { ST, ft, today } from '../../labels';
const depts = ref([]), dept = ref(null), rows = ref([]), msg = ref('');
async function load() { if (!dept.value) return; try { rows.value = (await api.get('/queue/board', { params: { department_id: dept.value, date: today() } })).data; getSocket()?.emit('queue:watch', { date: today(), department_id: dept.value }); } catch (e) { msg.value = err(e); } }
async function next() { msg.value = ''; try { await api.post('/queue/call-next', { department_id: dept.value }); load(); } catch (e) { msg.value = err(e); } }
async function checkIn(r) { try { await api.post(`/queue/check-in/${r.id}`); load(); } catch (e) { msg.value = err(e); } }
async function setStatus(r, s) { try { await api.patch(`/appointments/${r.id}/status`, { status: s }); load(); } catch (e) { msg.value = err(e); } }
onMounted(async () => { depts.value = (await api.get('/departments')).data; dept.value = depts.value[0]?.id; getSocket()?.on('queue:update', load); });
onUnmounted(() => getSocket()?.off('queue:update', load)); watch(dept, load);
</script>
<template>
  <Card><div class="row sp"><h2 style="margin:0">คิววันนี้</h2><div class="row"><select style="width:auto" v-model="dept"><option v-for="d in depts" :key="d.id" :value="d.id">{{ d.name_th }}</option></select>
    <Button variant="default" @click="next"><AppIcon name="megaphone" :size="16" />เรียกคิวถัดไป</Button></div></div>
    <p class="err" v-if="msg">{{ msg }}</p><p class="mu" v-if="!rows.length">วันนี้ยังไม่มีคิวในแผนกนี้</p>
    <div class="tbl"><table v-if="rows.length"><tr><th>คิว</th><th>เวลา</th><th>ผู้ใช้บริการ</th><th>แพทย์</th><th>สถานะ</th><th></th></tr>
      <tr v-for="r in rows" :key="r.id"><td><b>{{ r.queue_label }}</b></td><td>{{ ft(r.start_time) }}</td><td>{{ r.patient_name }}</td><td>{{ r.doctor_name }}</td><td><Badge  :class="r.status">{{ ST[r.status] }}</Badge></td>
        <td class="row"><Button size="sm"  v-if="r.status==='confirmed'" @click="checkIn(r)">เช็กอิน</Button><Button size="sm"  v-if="r.status==='in_service'" @click="setStatus(r,'completed')">เสร็จสิ้น</Button><Button size="sm"  v-if="r.status==='confirmed'||r.status==='checked_in'" @click="setStatus(r,'no_show')">ไม่มา</Button></td></tr></table></div></Card>
</template>
