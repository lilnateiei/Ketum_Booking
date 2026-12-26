<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { api, err } from '../api';
import { getSocket } from '../socket';
import { useAuth } from '../stores/auth';
import { fdt } from '../labels';
const auth = useAuth(), isPatient = auth.user.role === 'patient';
const status = ref({ open: true, doctors: [] }), convs = ref([]), conv = ref(null), msgs = ref([]), draft = ref(''), msg = ref(''), box = ref(null);
const doctorId = computed({ get: () => conv.value?.current_doctor_id, set: v => changeDoctor(v) });
const curDoc = computed(() => status.value.doctors.find(d => d.id === conv.value?.current_doctor_id));
const scroll = () => nextTick(() => { if (box.value) box.value.scrollTop = box.value.scrollHeight; });
async function open(id) {
  const c = (await api.get(isPatient ? '/chat/me' : `/chat/conversations/${id}`)).data;
  conv.value = c; msgs.value = c.messages; getSocket()?.emit('chat:join', { conversation_id: c.id });
  api.post(`/chat/conversations/${c.id}/read`).catch(() => { }); auth.chatNew = 0; scroll();
}
const loadList = async () => { if (!isPatient) convs.value = (await api.get('/chat/conversations')).data; };
async function send() {
  const body = draft.value.trim(); if (!body) return; msg.value = '';
  try { const m = (await api.post(`/chat/conversations/${conv.value.id}/messages`, { body })).data; draft.value = ''; if (!msgs.value.some(x => x.id === m.id)) msgs.value.push(m); scroll(); }
  catch (e) { msg.value = err(e); }
}
async function changeDoctor(id) { try { await api.patch(`/chat/conversations/${conv.value.id}/doctor`, { doctor_id: +id }); } catch (e) { msg.value = err(e); } }
const onMsg = m => {
  if (conv.value && m.conversation_id === conv.value.id) {
    if (!msgs.value.some(x => x.id === m.id)) msgs.value.push(m);
    if (m.sender_id !== auth.user.id) api.post(`/chat/conversations/${conv.value.id}/read`).catch(() => { }); scroll(); auth.chatNew = 0;
  }
  loadList();
};
const onRead = ({ conversation_id, by }) => { if (conv.value?.id === conversation_id) msgs.value.forEach(m => { if (m.sender_id !== by && !m.read_at) m.read_at = new Date().toISOString(); }); };
const onDoc = ({ conversation_id, doctor_id, doctor_name }) => { if (conv.value?.id === conversation_id) { conv.value.current_doctor_id = doctor_id; conv.value.doctor_name = doctor_name; } loadList(); };
const onPres = p => { const d = status.value.doctors.find(x => x.id === p.doctor_id); if (d) d.online = p.online; };
const label = m => m.sender_role === 'doctor' ? m.doctor_name : m.sender_name;
onMounted(async () => {
  status.value = (await api.get('/chat/status')).data; await loadList(); if (isPatient) await open();
  const s = getSocket(); s?.on('chat:message', onMsg); s?.on('chat:read', onRead); s?.on('chat:doctor', onDoc); s?.on('presence', onPres);
});
onUnmounted(() => { const s = getSocket(); s?.off('chat:message', onMsg); s?.off('chat:read', onRead); s?.off('chat:doctor', onDoc); s?.off('presence', onPres); });
</script>
<template>
  <div class="two">
    <Card class="list" v-if="!isPatient">
      <h2>ห้องแชท</h2>
      <p class="mu" v-if="!convs.length">ยังไม่มีการสนทนา</p>
      <Button v-for="c in convs" :key="c.id" :variant="(conv?.id === c.id) ? 'default' : 'outline'"
        @click="open(c.id)"><b>{{ c.patient_name }}</b><span class="badge" v-if="c.unread">{{ c.unread
        }}</span><br><span class="mu" style="color:inherit">{{ c.last_body || '—' }}</span></Button>
    </Card>
    <Card :style="isPatient ? 'grid-column:1/-1' : ''">
      <div class="row sp">
        <h2 style="margin:0">แชทกับแพทย์</h2>

        <Badge :class="status.open ? 'online' : 'offline'">{{ status.open ? 'เปิดให้บริการแชท' : 'ปิดแชทแล้ว'
          }}<template v-if="status.open_time"> {{ status.open_time }}–{{ status.close_time }} น.</template>
        </Badge>
      </div>
      <div v-if="conv" class="row" style="margin:10px 0">
        <span v-if="isPatient">แพทย์ที่ดูแล: <b>{{ conv.doctor_name || 'รอมอบหมาย' }}</b></span>
        <select v-else style="width:auto" v-model="doctorId">
          <option v-for="d in status.doctors" :key="d.id" :value="d.id">{{ d.display_name }} ({{ d.online ? 'ออนไลน์' :
            'ออฟไลน์' }})</option>
        </select>
        <Badge :class="curDoc?.online ? 'online' : 'offline'" v-if="curDoc"><span class="dot"></span> {{ curDoc.online ?
          'ออนไลน์'
          : 'ออฟไลน์' }}</Badge>
      </div>
      <p class="mu" v-else>เลือกห้องแชทจากรายการด้านซ้าย</p>
      <div class="chat" ref="box" v-if="conv">
        <div v-for="m in msgs" :key="m.id" class="m"
          :class="m.body.startsWith('[ระบบ]') ? 'sys' : m.sender_id === auth.user.id ? 'me' : ''">
          <small v-if="!m.body.startsWith('[ระบบ]')">{{ label(m) }} · {{ fdt(m.created_at) }}</small>{{ m.body }}
          <small v-if="m.sender_id === auth.user.id && !m.body.startsWith('[ระบบ]')">{{ m.read_at ? 'อ่านแล้ว' :
            'ส่งแล้ว'
            }}</small>
        </div>
      </div>
      <p class="err" v-if="msg">{{ msg }}</p>
      <div class="row" style="margin-top:10px;flex-wrap:nowrap" v-if="conv"><Input v-model="draft" @keyup.enter="send"
          :placeholder="status.open ? 'พิมพ์ข้อความ' : 'นอกเวลาให้บริการแชท'" /><Button variant="default"
          :disabled="!draft.trim()" @click="send"><AppIcon name="send" :size="15" />ส่ง</Button></div>
      <p class="mu">ข้อความทั้งหมดถูกเก็บเป็นประวัติการสนทนา</p>
    </Card>
  </div>
</template>
