<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, onMounted, onUnmounted, watch } from 'vue';
import { api, err } from '../../api';
import { getSocket } from '../../socket';
import { useAuth } from '../../stores/auth';
import { ST, ft, today } from '../../labels';
const auth = useAuth(), isDoctor = auth.user?.role === 'doctor';
const depts = ref([]), dept = ref(null), boardDate = ref(today()), rows = ref([]), msg = ref('');
async function load() { if (!dept.value || !boardDate.value) return; try { rows.value = (await api.get('/queue/board', { params: { department_id: dept.value, date: boardDate.value } })).data; getSocket()?.emit('queue:watch', { date: boardDate.value, department_id: dept.value }); } catch (e) { msg.value = err(e); } }
async function next() { msg.value = ''; try { await api.post('/queue/call-next', { department_id: dept.value }); load(); } catch (e) { msg.value = err(e); } }
async function claim(r) { msg.value = ''; try { await api.post(`/queue/claim/${r.id}`); await load(); } catch (e) { msg.value = err(e); } }
async function checkIn(r) { try { await api.post(`/queue/check-in/${r.id}`); load(); } catch (e) { msg.value = err(e); } }
async function setStatus(r, s) { try { await api.patch(`/appointments/${r.id}/status`, { status: s }); load(); } catch (e) { msg.value = err(e); } }
onMounted(async () => {
  const all = (await api.get('/departments')).data;
  if (isDoctor) {
    const docs = (await api.get('/doctors')).data;
    const mine = docs.find(d => Number(d.id) === Number(auth.user.doctor_id));
    depts.value = mine ? all.filter(d => Number(d.id) === Number(mine.department_id)) : [];
    dept.value = depts.value[0]?.id;
  } else { depts.value = all; dept.value = depts.value[0]?.id; }
  getSocket()?.on('queue:update', load);
});
onUnmounted(() => getSocket()?.off('queue:update', load)); watch([dept, boardDate], load);
</script>
<template>
  <Card><div class="row sp"><h2 style="margin:0">{{ isDoctor ? 'คิวของแผนกที่รอรับ' : 'คิววันนี้' }}</h2><div class="row"><select v-if="!isDoctor" style="width:auto" v-model="dept"><option v-for="d in depts" :key="d.id" :value="d.id">{{ d.name_th }}</option></select><span v-else class="mu">{{ depts[0]?.name_th }}</span>
    <input v-model="boardDate" type="date" aria-label="วันที่แสดงคิว" style="width:auto" />
    <Button v-if="!isDoctor && boardDate === today()" variant="default" @click="next"><AppIcon name="megaphone" :size="16" />เรียกคิวถัดไป</Button></div></div>
    <p class="err" v-if="msg">{{ msg }}</p><p class="mu" v-if="!rows.length">วันนี้ยังไม่มีคิวในแผนกนี้</p>
    <div class="tbl"><table v-if="rows.length"><thead><tr><th>คิว</th><th>เวลา</th><th>ผู้ใช้บริการ</th><th>แพทย์</th><th>สถานะ</th><th></th></tr></thead><tbody>
      <tr v-for="r in rows" :key="r.id"><td><b>{{ r.queue_label }}</b></td><td>{{ ft(r.start_time) }}</td><td>{{ r.patient_name }}</td><td>{{ r.doctor_name || 'รอแพทย์รับคิว' }}</td><td><Badge :class="r.doctor_id ? r.status : 'near_full'">{{ r.doctor_id ? ST[r.status] : 'รอแพทย์รับคิว' }}</Badge></td>
        <td class="row"><Button size="sm" variant="default" v-if="isDoctor && !r.doctor_id && ['confirmed','checked_in'].includes(r.status)" :disabled="!r.can_claim" @click="claim(r)"><AppIcon name="check" :size="14" />{{ r.can_claim ? 'รับคิว' : 'ไม่เข้าเวร' }}</Button><Button size="sm" v-if="!isDoctor && r.status==='confirmed' && r.doctor_id" @click="checkIn(r)">เช็กอิน</Button><Button size="sm" variant="default" v-if="isDoctor && r.doctor_id && ['confirmed','checked_in'].includes(r.status)" @click="setStatus(r,'in_service')">เริ่มรับบริการ</Button><Button size="sm" v-if="r.status==='in_service' && (isDoctor || r.doctor_id)" @click="setStatus(r,'completed')">เสร็จสิ้น</Button><Button size="sm" v-if="!isDoctor && r.doctor_id && ['confirmed','checked_in'].includes(r.status)" @click="setStatus(r,'no_show')">ไม่มา</Button></td></tr></tbody></table></div></Card>
</template>
