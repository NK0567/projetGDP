<script lang="ts" setup>
import { computed } from 'vue'
import type { StatusTone } from '@/components/ui/status-pill/StatusPill.vue'
import { useOptionsStore } from '@/stores/optionsStore'
import type { DeliveryRequestStatus } from '../domain/deliveryRequest'

const props = defineProps<{ status: DeliveryRequestStatus }>()

const TONES: Record<DeliveryRequestStatus, StatusTone> = {
  pending: 'warning',
  planned: 'info',
  partially_delivered: 'info',
  delivered: 'success',
  expired: 'danger',
  rejected: 'danger',
  cancelled: 'neutral'
}

const optionsStore = useOptionsStore()
const label = computed(() => optionsStore.getOptionLabel('deliveryRequestStatus', props.status))
</script>

<template>
  <span
    v-if="status === 'partially_delivered'"
    class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap bg-violet-100 text-violet-700"
  >
    {{ label }}
  </span>
  <StatusPill v-else :label="label" :tone="TONES[status]" />
</template>
