<script lang="ts" setup>
import { computed } from 'vue'
import type { StatusTone } from '@/components/ui/status-pill/StatusPill.vue'
import { useOptionsStore } from '@/stores/optionsStore'
import type { BonStatus } from '../types/bon.types'

const props = defineProps<{ status: BonStatus }>()
const TONES: Record<BonStatus, StatusTone> = {
  issued: 'neutral',
  sent: 'warning',
  confirmed: 'success',
  cancelled: 'danger'
}
const optionsStore = useOptionsStore()
const label = computed(() => optionsStore.getOptionLabel('bonStatus', props.status))
</script>

<template>
  <StatusPill :label="label" :tone="TONES[props.status]" />
</template>
