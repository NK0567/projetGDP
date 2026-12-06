<script lang="ts" setup>
import { computed } from 'vue'
import { useOptionsStore } from '@/stores/optionsStore'
import type { TourStatus } from '../types/tour.types'

const props = defineProps<{ status: TourStatus }>()

/* The colors of the models (Figma): en saisie in violet, dispatchée in blue, validée in green. */
const TONES: Record<TourStatus, string> = {
  entry: 'bg-violet-100 text-violet-700',
  dispatched: 'bg-sky-100 text-sky-700',
  validated: 'bg-emerald-100 text-emerald-700',
  confirmed: 'bg-success-bg text-success'
}

const optionsStore = useOptionsStore()
const label = computed(() => optionsStore.getOptionLabel('tourStatus', props.status))
</script>

<template>
  <span
    class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap"
    :class="TONES[props.status]"
    :data-testid="`tour-status-${props.status}`"
  >
    {{ label }}
  </span>
</template>
