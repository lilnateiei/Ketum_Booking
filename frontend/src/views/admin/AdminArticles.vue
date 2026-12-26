<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, reactive, onMounted } from 'vue';
import { api, err } from '../../api';
import { KIND } from '../../labels';
const list = ref([]), cats = ref([]), msg = ref(''), newCat = ref('');
const blank = () => ({ id: null, title: '', kind: 'article', category_id: null, excerpt: '', content: '', cover_url: '', status: 'draft', media: [] });
const f = reactive(blank());
const load = async () => { list.value = (await api.get('/admin/articles')).data; cats.value = (await api.get('/articles/categories')).data; if (!f.category_id) f.category_id = cats.value[0]?.id; };
async function edit(a) { Object.assign(f, blank(), (await api.get(`/admin/articles/${a.id}`)).data); window.scrollTo({ top: 0 }); }
async function save() {
  msg.value = ''; const body = { title: f.title, kind: f.kind, category_id: f.category_id, excerpt: f.excerpt, content: f.content, cover_url: f.cover_url, status: f.status, media: f.media };
  try { f.id ? await api.put(`/admin/articles/${f.id}`, body) : await api.post('/admin/articles', body); Object.assign(f, blank(), { category_id: cats.value[0]?.id }); msg.value = 'บันทึกแล้ว'; load(); } catch (e) { msg.value = err(e); }
}
async function del(a) { if (confirm(`ลบ “${a.title}”?`)) { await api.delete(`/admin/articles/${a.id}`); load(); } }
async function upload(ev, asCover) {
  const file = ev.target.files[0]; if (!file) return; const fd = new FormData(); fd.append('file', file);
  try { const r = (await api.post('/admin/upload', fd)).data; if (asCover) f.cover_url = r.url; else f.media.push({ media_type: r.type, url: r.url, caption: '' }); } catch (e) { msg.value = err(e); } ev.target.value = '';
}
async function addCat() { if (!newCat.value.trim()) return; await api.post('/admin/article-categories', { name: newCat.value }); newCat.value = ''; load(); }
onMounted(load);
</script>
<template>
  <div class="admin-article-layout"><Card class="admin-article-form"><h2 class="icon-heading"><AppIcon name="file" :size="18" />{{ f.id ? 'แก้ไขบทความ' : 'เพิ่มบทความ / ข่าวสาร / ประกาศ' }}</h2>
    <label>หัวข้อ</label><Input v-model="f.title" />
    <div class="row"><div class="grow"><label>ประเภท</label><select v-model="f.kind"><option v-for="(v,k) in KIND" :key="k" :value="k">{{ v }}</option></select></div>
      <div class="grow"><label>หมวดหมู่</label><select v-model="f.category_id"><option v-for="c in cats" :key="c.id" :value="c.id">{{ c.name }}</option></select></div>
      <div class="grow"><label>สถานะ</label><select v-model="f.status"><option value="draft">ฉบับร่าง</option><option value="published">เผยแพร่</option><option value="archived">เก็บถาวร</option></select></div></div>
    <label>คำโปรย</label><Input v-model="f.excerpt" /><label>เนื้อหา</label><textarea rows="6" v-model="f.content"></textarea>
    <label>รูปปก (อัปโหลด)</label><input type="file" accept="image/*" @change="upload($event,true)"><img v-if="f.cover_url" :src="f.cover_url" alt="" style="max-height:80px;margin-top:6px">
    <label>รูปภาพ/วิดีโอประกอบ (JPG, PNG, WEBP, MP4, WEBM)</label><input type="file" accept="image/*,video/mp4,video/webm" @change="upload($event,false)">
    <div class="row" v-for="(m,i) in f.media" :key="i" style="margin-top:6px"><Badge>{{ m.media_type }}</Badge><span class="mu">{{ m.url }}</span><Input class="grow" v-model="m.caption" placeholder="คำอธิบาย" /><Button size="sm" variant="destructive"  @click="f.media.splice(i,1)">ลบ</Button></div>
    <p class="mu" v-if="msg">{{ msg }}</p><div class="row" style="margin-top:10px"><Button variant="default" @click="save"><AppIcon name="check" :size="15" />{{ f.id ? 'บันทึกการแก้ไข' : 'เพิ่มบทความ' }}</Button><Button v-if="f.id" @click="Object.assign(f,blank(),{category_id:cats[0]?.id})">ยกเลิกการแก้ไข</Button></div></Card>
  <Card class="admin-article-categories"><h2>หมวดหมู่</h2><div class="row"><Input class="grow" v-model="newCat" placeholder="ชื่อหมวดหมู่ใหม่" /><Button @click="addCat"><AppIcon name="plus" :size="15" />เพิ่ม</Button></div>
    <div class="category-chip-list"><Badge v-for="c in cats" :key="c.id">{{ c.name }}</Badge></div></Card></div>
  <Card><h2>บทความทั้งหมด</h2><div class="tbl"><table><tr><th>หัวข้อ</th><th>ประเภท</th><th>หมวด</th><th>สถานะ</th><th>อ่าน</th><th></th></tr>
    <tr v-for="a in list" :key="a.id"><td>{{ a.title }}</td><td>{{ KIND[a.kind] }}</td><td>{{ a.category }}</td><td>{{ a.status }}</td><td>{{ a.view_count }}</td><td class="row"><Button size="sm"  @click="edit(a)">แก้ไข</Button><Button size="sm" variant="destructive"  @click="del(a)">ลบ</Button></td></tr></table></div></Card>
</template>
