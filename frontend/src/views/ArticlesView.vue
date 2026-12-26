<script setup>
import Badge from '@/components/ui/Badge.vue';
import Button from '@/components/ui/Button.vue';
import Card from '@/components/ui/Card.vue';
import Input from '@/components/ui/Input.vue';
import AppIcon from '@/components/ui/AppIcon.vue';
import { ref, computed, onMounted, watch } from 'vue';
import { api } from '../api';
import { KIND } from '../labels';
const list = ref([]), cats = ref([]), cat = ref(''), kind = ref(''), kw = ref(''), open = ref(null);
const announcement = computed(() => list.value.find(a => a.kind === 'announcement'));
const articles = computed(() => list.value.filter(a => a.id !== announcement.value?.id));
async function load() { list.value = (await api.get('/articles', { params: { q: kw.value || undefined, category_id: cat.value || undefined, kind: kind.value || undefined } })).data; }
async function show(a) { open.value = (await api.get('/articles/' + a.slug)).data; window.scrollTo({ top: 0 }); }
onMounted(async () => { cats.value = (await api.get('/articles/categories')).data; load(); });
let t; watch(kw, () => { clearTimeout(t); t = setTimeout(load, 350); }); watch([cat, kind], load);
</script>
<template>
  <Card v-if="open" class="article-detail"><Button size="sm" @click="open=null"><AppIcon name="arrowRight" class="back-arrow" :size="15" />กลับไปบทความ</Button>
    <h2 style="margin-top:16px">{{ open.title }}</h2><p class="mu"><Badge>{{ open.category }}</Badge> {{ KIND[open.kind] }}</p>
    <img v-if="open.cover_url" :src="open.cover_url" alt="" style="max-width:100%;border-radius:12px">
    <p class="pre">{{ open.content }}</p>
    <div v-for="m in open.media" :key="m.id"><img v-if="m.media_type==='image'" :src="m.url" :alt="m.caption||''" style="max-width:100%;border-radius:12px"><video v-else :src="m.url" controls style="max-width:100%"></video><p class="mu" v-if="m.caption">{{ m.caption }}</p></div></Card>
  <template v-else>
    <Card class="article-filter"><div class="article-search"><AppIcon name="search" :size="18" /><Input v-model="kw" placeholder="ค้นหาบทความหรือประกาศ..." /></div>
      <div class="row article-filter-row"><Button :variant="(!cat) ? 'default' : 'outline'" @click="cat=''">ทั้งหมด</Button><Button v-for="c in cats" :key="c.id" :variant="(cat===c.id) ? 'default' : 'outline'" @click="cat=c.id">{{ c.name }}</Button>
        <select class="article-kind-filter" v-model="kind"><option value="">ทุกประเภท</option><option v-for="(v,k) in KIND" :key="k" :value="k">{{ v }}</option></select></div></Card>
    <article class="announcement-banner" v-if="announcement" @click="show(announcement)">
      <AppIcon name="file" :size="20" /><div class="announcement-copy"><div><Badge>ประกาศโรงพยาบาล</Badge><span class="mu"> {{ announcement.category }}</span></div><b>{{ announcement.title }}</b><p>{{ announcement.excerpt }}</p></div><Button size="sm" variant="outline" @click.stop="show(announcement)">อ่านต่อ</Button>
    </article>
    <p class="mu" v-if="!articles.length && !announcement">ไม่พบบทความ</p>
    <section class="article-list" v-if="articles.length">
      <h2>บทความสุขภาพ</h2>
      <div class="article-cards">
        <article class="article-card" v-for="a in articles" :key="a.id">
          <img v-if="a.cover_url" :src="a.cover_url" :alt="a.title" class="article-cover">
          <div class="article-card-body"><div class="article-meta"><Badge>{{ a.category }}</Badge><span>{{ KIND[a.kind] }}</span></div><h3>{{ a.title }}</h3><p>{{ a.excerpt }}</p><button class="article-read" @click="show(a)">อ่านต่อ <AppIcon name="arrowRight" :size="15" /></button></div>
        </article>
      </div>
    </section>
  </template>
</template>
