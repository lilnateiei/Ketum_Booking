<script setup>
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';
const props = defineProps({ variant: { type: String, default: 'outline' }, size: { type: String, default: 'default' }, class: null });
const variants = cva('inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-45 disabled:cursor-not-allowed', {
  variants: {
    variant: {
      default: 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90',
      outline: 'border border-input bg-card shadow-xs hover:bg-accent hover:text-accent-foreground',
      destructive: 'border border-destructive/40 bg-card text-destructive hover:bg-destructive/10'
    },
    size: { default: 'min-h-10 px-4 py-2', sm: 'min-h-8 px-3' }
  }
});
</script>
<template><button type="button" :class="cn(variants({ variant: props.variant, size: props.size }), props.class)"><slot /></button></template>
