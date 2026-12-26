<script setup>
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, err } from '../api';
import { useAuth } from '../stores/auth';
const auth = useAuth(), router = useRouter();
const mode = ref('login'), f = reactive({ email: '', password: '', full_name: '', phone: '', code: '', password2: '' }), msg = ref(''), info = ref(''), busy = ref(false);
const go = u => router.push(u.role === 'patient' ? '/book' : '/admin');
async function run(fn) { msg.value = ''; info.value = ''; busy.value = true; try { await fn(); } catch (e) { msg.value = err(e); if (e.response?.data?.need_verify) mode.value = 'otp'; } finally { busy.value = false; } }
const login = () => run(async () => { const d = (await api.post('/auth/login', { email: f.email, password: f.password })).data; auth.setSession(d); go(d.user); });
const register = () => run(async () => { await api.post('/auth/register', { email: f.email, password: f.password, full_name: f.full_name, phone: f.phone || undefined }); mode.value = 'otp'; info.value = 'ส่งรหัส OTP ไปที่อีเมลของคุณแล้ว'; });
const verify = () => run(async () => { const d = (await api.post('/auth/verify-otp', { email: f.email, code: f.code })).data; auth.setSession(d); go(d.user); });
const resend = () => run(async () => { await api.post('/auth/resend-otp', { email: f.email, purpose: mode.value === 'reset' ? 'reset_password' : 'register' }); info.value = 'ส่งรหัสใหม่แล้ว'; });
const forgot = () => run(async () => { await api.post('/auth/forgot', { email: f.email }); mode.value = 'reset'; info.value = 'หากอีเมลนี้มีในระบบ เราส่งรหัส OTP ให้แล้ว'; });
const reset = () => run(async () => { await api.post('/auth/reset', { email: f.email, code: f.code, password: f.password2 }); mode.value = 'login'; info.value = 'ตั้งรหัสผ่านใหม่แล้ว กรุณาเข้าสู่ระบบ'; });
</script>
<template>
  <Card style="max-width:440px;margin:20px auto">
    <div class="row" v-if="['login', 'register'].includes(mode)">
      <Button :variant="(mode === 'login') ? 'default' : 'outline'" @click="mode = 'login'">เข้าสู่ระบบ</Button>
      <Button :variant="(mode === 'register') ? 'default' : 'outline'" @click="mode = 'register'">สมัครสมาชิก</Button>
    </div>
    <h2 v-else-if="mode === 'otp'">ยืนยันอีเมลด้วย OTP</h2>
    <h2 v-else-if="mode === 'forgot'">ลืมรหัสผ่าน</h2>
    <h2 v-else>ตั้งรหัสผ่านใหม่</h2>
    <label>อีเมล</label><Input v-model="f.email" type="email" autocomplete="email" />
    <template v-if="mode === 'login'"><label>รหัสผ่าน</label><Input v-model="f.password" type="password"
        autocomplete="current-password" @keyup.enter="login" />
      <p class="err" v-if="msg">{{ msg }}</p>
      <p class="mu" v-if="info">{{ info }}</p>
      <div class="row"><Button variant="default" :disabled="busy" @click="login">เข้าสู่ระบบ</Button><Button size="sm"
          @click="mode = 'forgot'">ลืมรหัสผ่าน</Button></div>
    </template>
    <template v-if="mode === 'register'">
      <label>ชื่อ-นามสกุล</label>
       <Input v-model="f.full_name" />
      <label>เบอร์โทร (ไม่บังคับ)</label>
      <Input v-model="f.phone" inputmode="tel" />
      <label>รหัสผ่าน (อย่างน้อย 8 ตัวอักษร)</label>
      <Input v-model="f.password" type="password" autocomplete="new-password" />
      <p class="err" v-if="msg">{{ msg }}</p>
      <Button variant="default" class="mt-3" :disabled="busy" @click="register">สมัครและส่งรหัส OTP</Button>
    </template>

    <template v-if="mode === 'otp'">
      <p class="mu">{{ info || 'กรอกรหัส OTP 6 หลักที่ส่งไปยังอีเมลของคุณ' }}</p>
      <Input v-model="f.code" inputmode="numeric" maxlength="6" placeholder="รหัส 6 หลัก" />
      <p class="err" v-if="msg">{{ msg }}</p>
      <div class="row" style="margin-top:8px">
        <Button variant="default" :disabled="busy" @click="verify">ยืนยัน</Button>
        <Button @click="resend">ส่งรหัสใหม่</Button>
      </div>
    </template>

    <template v-if="mode === 'forgot'">
      <p class="err" v-if="msg">{{ msg }}</p>
      <div class="row" style="margin-top:8px"><Button variant="default" :disabled="busy" @click="forgot">ส่งรหัส
          OTP</Button><Button @click="mode = 'login'">กลับ</Button></div>
    </template>
    <template v-if="mode === 'reset'">
      <p class="mu">{{ info }}</p><label>รหัส OTP</label><Input v-model="f.code" inputmode="numeric"
        maxlength="6" /><label>รหัสผ่านใหม่</label><Input v-model="f.password2" type="password" />
      <p class="err" v-if="msg">{{ msg }}</p><Button variant="default" :disabled="busy"
        @click="reset">ตั้งรหัสผ่านใหม่</Button>
    </template>
  </Card>
</template>
