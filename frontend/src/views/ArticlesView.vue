<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import { ref, onMounted, watch } from 'vue';
import { api } from '../api';
import { KIND } from '../labels';
const list = ref([]), cats = ref([]), cat = ref(''), kind = ref(''), kw = ref(''), open = ref(null);
async function load() { list.value = (await api.get('/articles', { params: { q: kw.value || undefined, category_id: cat.value || undefined, kind: kind.value || undefined } })).data; }
async function show(a) { open.value = (await api.get('/articles/' + a.slug)).data; window.scrollTo({ top: 0 }); }
onMounted(async () => { cats.value = (await api.get('/articles/categories')).data; load(); });
let t; watch(kw, () => { clearTimeout(t); t = setTimeout(load, 350); }); watch([cat, kind], load);
</script>
<template>
  <Card  v-if="open"><Button size="sm"  @click="open=null">← กลับ</Button>
    <h2 style="margin-top:10px">{{ open.title }}</h2><p class="mu"><Badge>{{ open.category }}</Badge> {{ KIND[open.kind] }}</p>
    <img v-if="open.cover_url" :src="open.cover_url" alt="" style="max-width:100%;border-radius:12px">
    <p class="pre">{{ open.content }}</p>
    <div v-for="m in open.media" :key="m.id"><img v-if="m.media_type==='image'" :src="m.url" :alt="m.caption||''" style="max-width:100%;border-radius:12px"><video v-else :src="m.url" controls style="max-width:100%"></video><p class="mu" v-if="m.caption">{{ m.caption }}</p></div></Card>
  <template v-else>
    <Card><Input v-model="kw" placeholder="ค้นหาบทความ" />
      <div class="row" style="margin-top:8px"><Button :variant="(!cat) ? 'default' : 'outline'" @click="cat=''">ทั้งหมด</Button><Button v-for="c in cats" :key="c.id" :variant="(cat===c.id) ? 'default' : 'outline'" @click="cat=c.id">{{ c.name }}</Button>
        <select style="width:auto" v-model="kind"><option value="">ทุกประเภท</option><option v-for="(v,k) in KIND" :key="k" :value="k">{{ v }}</option></select></div></Card>
    <p class="mu" v-if="!list.length">ไม่พบบทความ</p>
    <Card  v-for="a in list" :key="a.id"><div class="row"><img v-if="a.cover_url" :src="a.cover_url" alt="" style="width:96px;height:72px;object-fit:cover;border-radius:10px">
      <div class="grow"><b>{{ a.title }}</b><div class="mu"><Badge>{{ a.category }}</Badge> {{ KIND[a.kind] }}</div><div>{{ a.excerpt }}</div></div><Button @click="show(a)">อ่านต่อ</Button></div></Card>
  </template>
</template>
