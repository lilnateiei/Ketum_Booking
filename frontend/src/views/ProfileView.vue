<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import { reactive, ref, onMounted } from 'vue';
import { api, err } from '../api';
import { useAuth } from '../stores/auth';
import { ST, fd, ft } from '../labels';
const auth = useAuth(), f = reactive({ full_name: '', phone: '', birth_date: '', line_user_id: '', email: '' }), pw = reactive({ old_password: '', new_password: '' }), hist = ref([]), msg = ref('');
onMounted(async () => { const u = (await api.get('/me')).data; Object.assign(f, { ...u, birth_date: (u.birth_date || '').slice(0, 10), phone: u.phone || '', line_user_id: u.line_user_id || '' }); hist.value = (await api.get('/me/appointments')).data; });
async function save() { msg.value = ''; try { const u = (await api.put('/me', f)).data; auth.user.full_name = u.full_name; localStorage.setItem('user', JSON.stringify(auth.user)); auth.say('บันทึกข้อมูลแล้ว'); } catch (e) { msg.value = err(e); } }
async function changePw() { msg.value = ''; try { await api.put('/me/password', pw); pw.old_password = pw.new_password = ''; auth.say('เปลี่ยนรหัสผ่านแล้ว'); } catch (e) { msg.value = err(e); } }
</script>
<template>
  <Card><h2>ข้อมูลส่วนตัวและข้อมูลติดต่อ</h2>
    <label>อีเมล</label><Input :value="f.email" disabled /><label>ชื่อ-นามสกุล</label><Input v-model="f.full_name" /><label>เบอร์โทร</label><Input v-model="f.phone" inputmode="tel" />
    <label>วันเกิด</label><Input v-model="f.birth_date" type="date" /><label>LINE User ID (สำหรับรับแจ้งเตือนผ่าน LINE)</label><Input v-model="f.line_user_id" />
    <p class="err" v-if="msg">{{ msg }}</p><div class="row" style="margin-top:10px"><Button variant="default"  @click="save">บันทึก</Button></div>
    <h3>เปลี่ยนรหัสผ่าน</h3><label>รหัสผ่านเดิม</label><Input v-model="pw.old_password" type="password" /><label>รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)</label><Input v-model="pw.new_password" type="password" />
    <div class="row" style="margin-top:10px"><Button :disabled="!pw.old_password||pw.new_password.length<8" @click="changePw">เปลี่ยนรหัสผ่าน</Button></div></Card>
  <Card><h2>ประวัติการจองคิว</h2><div class="tbl"><table><tr><th>คิว</th><th>วันที่</th><th>เวลา</th><th>แพทย์</th><th>สถานะ</th></tr>
    <tr v-for="b in hist" :key="b.id"><td>{{ b.queue_label }}</td><td>{{ fd(b.appointment_date) }}</td><td>{{ ft(b.start_time) }}</td><td>{{ b.doctor_name }}</td><td><Badge  :class="b.status">{{ ST[b.status] }}</Badge></td></tr></table></div></Card>
</template>
