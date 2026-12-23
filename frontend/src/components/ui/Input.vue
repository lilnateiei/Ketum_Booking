<script setup>
import { cn } from '@/lib/utils';
defineOptions({ inheritAttrs: false });
const model = defineModel();
</script>
<template><input v-model="model" v-bind="$attrs" :class="cn('flex min-h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:bg-muted disabled:opacity-60')"></template>
