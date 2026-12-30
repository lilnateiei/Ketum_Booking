<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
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
  <div class="profile-layout">
    <Card><h2 class="icon-heading"><AppIcon name="user" :size="18" />ข้อมูลส่วนตัวและข้อมูลติดต่อ</h2>
      <div class="profile-fields">
        <div class="profile-field"><label>อีเมล</label><Input :value="f.email" disabled /></div>
        <div class="profile-field"><label>ชื่อ-นามสกุล</label><Input v-model="f.full_name" /></div>
        <div class="profile-field"><label>เบอร์โทร</label><Input v-model="f.phone" inputmode="tel" placeholder="08x-xxx-xxxx" /></div>
        <div class="profile-field"><label>วันเกิด</label><Input v-model="f.birth_date" type="date" /></div>
        <div class="profile-field profile-field-wide"><label>LINE User ID (สำหรับรับแจ้งเตือนผ่าน LINE)</label><Input v-model="f.line_user_id" placeholder="กรอก LINE User ID" /></div>
      </div>
      <p class="err" v-if="msg">{{ msg }}</p><div class="row" style="margin-top:14px"><Button variant="default" @click="save"><AppIcon name="check" :size="16" />บันทึกข้อมูล</Button></div>
    </Card>
    <Card><h2 class="icon-heading"><AppIcon name="settings" :size="18" />เปลี่ยนรหัสผ่าน</h2>
      <label>รหัสผ่านเดิม</label><Input v-model="pw.old_password" type="password" placeholder="กรอกรหัสผ่านเดิม" />
      <label>รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)</label><Input v-model="pw.new_password" type="password" placeholder="อย่างน้อย 8 ตัวอักษร" />
      <p class="err" v-if="msg">{{ msg }}</p><div class="row" style="margin-top:14px"><Button :disabled="!pw.old_password||pw.new_password.length<8" @click="changePw">เปลี่ยนรหัสผ่าน</Button></div>
    </Card>
  </div>
  <Card><h2>ประวัติการจองคิว</h2><div class="tbl"><table><thead><tr><th>คิว</th><th>วันที่</th><th>เวลา</th><th>แพทย์</th><th>สถานะ</th></tr></thead><tbody>
    <tr v-for="b in hist" :key="b.id"><td>{{ b.queue_label }}</td><td>{{ fd(b.appointment_date) }}</td><td>{{ ft(b.start_time) }}</td><td>{{ b.doctor_name || (!b.doctor_id && ['confirmed','checked_in'].includes(b.status) ? 'รอแพทย์รับคิว' : '—') }}</td><td><Badge :class="!b.doctor_id && ['confirmed','checked_in'].includes(b.status) ? 'pending-doctor' : b.status">{{ !b.doctor_id && ['confirmed','checked_in'].includes(b.status) ? 'รอแพทย์รับคิว' : ST[b.status] }}</Badge></td></tr></tbody></table></div></Card>
</template>
