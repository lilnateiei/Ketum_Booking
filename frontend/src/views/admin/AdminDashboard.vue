<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, reactive, onMounted } from 'vue';
import { api, err, download } from '../../api';
import { ST, today } from '../../labels';
const stats = ref({}), depts = ref([]), rep = ref(null), msg = ref('');
const f = reactive({ from: today().slice(0, 8) + '01', to: today(), department_id: '' });
async function load() { msg.value = ''; try { rep.value = (await api.get('/admin/reports/summary', { params: { ...f, department_id: f.department_id || undefined } })).data; } catch (e) { msg.value = err(e); } }
const exp = fmt => download('/admin/reports/export', { ...f, department_id: f.department_id || undefined, format: fmt }, `report.${fmt}`).catch(e => { msg.value = err(e); });
onMounted(async () => { depts.value = (await api.get('/departments')).data; try { stats.value = (await api.get('/admin/stats')).data; } catch { /* no permission */ } load(); });
</script>
<template>
  <div class="grid"><Card  v-for="s in [['ผู้ใช้บริการ',stats.patients],['แพทย์',stats.doctors],['คิววันนี้',stats.today_total],['รอรับบริการวันนี้',stats.today_waiting],['คิวเดือนนี้',stats.month_total]]" :key="s[0]"><div class="mu">{{ s[0] }}</div><span class="big">{{ s[1] ?? '-' }}</span></Card></div>
  <Card><h2>รายงานการจอง การยกเลิก และผู้ไม่มาตามนัด</h2>
    <div class="row"><div><label>ตั้งแต่</label><Input type="date" v-model="f.from" /></div><div><label>ถึง</label><Input type="date" v-model="f.to" /></div>
      <div><label>แผนก</label><select v-model="f.department_id"><option value="">ทั้งหมด</option><option v-for="d in depts" :key="d.id" :value="d.id">{{ d.name_th }}</option></select></div>
      <Button variant="default" style="align-self:flex-end" @click="load"><AppIcon name="search" :size="15" />ดูรายงาน</Button><Button style="align-self:flex-end" @click="exp('xlsx')"><AppIcon name="download" :size="15" />ส่งออก Excel</Button><Button style="align-self:flex-end" @click="exp('pdf')"><AppIcon name="download" :size="15" />ส่งออก PDF</Button></div>
    <p class="err" v-if="msg">{{ msg }}</p>
    <template v-if="rep"><h3>ตามสถานะ</h3><div class="row"><Badge  v-for="s in rep.by_status" :key="s.status" :class="s.status">{{ ST[s.status] }}: {{ s.c }}</Badge></div>
      <h3>ตามแผนก</h3><table><tr><th>แผนก</th><th>ทั้งหมด</th><th>ยกเลิก</th><th>ไม่มาตามนัด</th></tr><tr v-for="d in rep.by_department" :key="d.name"><td>{{ d.name }}</td><td>{{ d.total }}</td><td>{{ d.cancelled }}</td><td>{{ d.no_show }}</td></tr></table>
      <h3>รายวัน</h3><div class="tbl"><table><tr><th>วันที่</th><th>ทั้งหมด</th><th>ยกเลิก</th><th>ไม่มาตามนัด</th></tr><tr v-for="d in rep.by_day" :key="d.d"><td>{{ d.d }}</td><td>{{ d.total }}</td><td>{{ d.cancelled }}</td><td>{{ d.no_show }}</td></tr></table></div></template></Card>
</template>
