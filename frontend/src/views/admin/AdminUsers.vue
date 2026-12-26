<script setup>
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, reactive, onMounted } from 'vue';
import { api, err } from '../../api';
import { ROLE } from '../../labels';
const users = ref([]), depts = ref([]), rp = ref({ roles: [], permissions: [] }), kw = ref(''), msg = ref('');
const nu = reactive({ email: '', password: '', full_name: '', role: 'staff', department_id: null, display_name: '', specialty: '' });
const load = async () => { users.value = (await api.get('/admin/users', { params: { q: kw.value || undefined } })).data; };
async function upd(u, patch) { msg.value = ''; try { await api.put(`/admin/users/${u.id}`, patch); Object.assign(u, patch); } catch (e) { msg.value = err(e); load(); } }
async function add() { msg.value = ''; try { await api.post('/admin/users', { ...nu, department_id: nu.role === 'doctor' ? +nu.department_id : undefined }); nu.email = nu.password = nu.full_name = ''; load(); } catch (e) { msg.value = err(e); } }
const has = (r, p) => r.permission_ids.includes(p.id);
async function toggle(r, p) { const ids = has(r, p) ? r.permission_ids.filter(i => i !== p.id) : [...r.permission_ids, p.id]; try { await api.put(`/admin/roles/${r.id}/permissions`, { permission_ids: ids }); r.permission_ids = ids; } catch (e) { msg.value = err(e); } }
onMounted(async () => { depts.value = (await api.get('/departments')).data; rp.value = (await api.get('/admin/roles')).data; load(); });
</script>
<template>
  <p class="err" v-if="msg">{{ msg }}</p>
  <Card><h2 class="icon-heading"><AppIcon name="settings" :size="18" />สิทธิ์การเข้าถึงระบบ (ตามประเภทบัญชี)</h2><div class="tbl"><table><tr><th>สิทธิ์</th><th v-for="r in rp.roles" :key="r.id">{{ r.name_th }}</th></tr>
    <tr v-for="p in rp.permissions" :key="p.id"><td>{{ p.description }}<br><span class="mu">{{ p.code }}</span></td><td v-for="r in rp.roles" :key="r.id"><input type="checkbox" :checked="r.code==='admin'||has(r,p)" :disabled="r.code==='admin'" @change="toggle(r,p)"></td></tr></table></div>
    <p class="mu">ผู้ดูแลระบบมีสิทธิ์ทุกอย่างเสมอ การเปลี่ยนสิทธิ์มีผลภายใน 30 วินาที</p></Card>
  <Card><h2 class="icon-heading"><AppIcon name="plus" :size="18" />เพิ่มบัญชี</h2><div class="row"><Input class="grow" v-model="nu.full_name" placeholder="ชื่อ-นามสกุล" /><Input class="grow" v-model="nu.email" placeholder="อีเมล" /><Input class="grow" v-model="nu.password" type="password" placeholder="รหัสผ่าน (8 ตัวขึ้นไป)" />
    <select style="width:auto" v-model="nu.role"><option v-for="(v,k) in ROLE" :key="k" :value="k">{{ v }}</option></select></div>
    <div class="row" v-if="nu.role==='doctor'" style="margin-top:8px"><select style="width:auto" v-model="nu.department_id"><option :value="null" disabled>เลือกแผนก</option><option v-for="d in depts" :key="d.id" :value="d.id">{{ d.name_th }}</option></select>
      <Input class="grow" v-model="nu.display_name" placeholder="ชื่อที่แสดง เช่น หมอสมใจ ใจดี" /><Input class="grow" v-model="nu.specialty" placeholder="ความเชี่ยวชาญ" /></div>
    <Button variant="default" style="margin-top:10px" @click="add"><AppIcon name="plus" :size="15" />เพิ่มบัญชี</Button></Card>
  <Card><h2 class="icon-heading"><AppIcon name="users" :size="18" />ผู้ใช้บริการและบัญชีทั้งหมด</h2><div class="row"><Input class="grow" v-model="kw" placeholder="ค้นหาชื่อ/อีเมล" @keyup.enter="load" /><Button @click="load"><AppIcon name="search" :size="15" />ค้นหา</Button></div>
    <div class="tbl" style="margin-top:8px"><table><tr><th>ชื่อ</th><th>อีเมล</th><th>ประเภท</th><th>สถานะ</th></tr>
      <tr v-for="u in users" :key="u.id"><td>{{ u.full_name }}</td><td>{{ u.email }}</td>
        <td><select :value="u.role" @change="upd(u,{role:$event.target.value})"><option v-for="(v,k) in ROLE" :key="k" :value="k">{{ v }}</option></select></td>
        <td><select :value="u.status" @change="upd(u,{status:$event.target.value})"><option value="active">ใช้งาน</option><option value="suspended">ระงับ</option><option value="deleted">ลบ</option></select></td></tr></table></div></Card>
</template>
