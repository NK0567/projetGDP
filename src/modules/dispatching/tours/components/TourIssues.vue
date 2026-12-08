<script lang="ts" setup>
import { computed } from 'vue'
import { TriangleAlert } from '@lucide/vue'
import type { TourCheck } from '../types/tour.types'

/**
 * The reason a tour cannot go on (meeting of 7 December): a red message instead of the list of
 * checks. What is still to load and a capacity that does not cover everything are not faults: a
 * partial delivery is allowed, the rest waits for another tour.
 */
const props = defineProps<{ checks?: TourCheck[]; messages?: string[] }>()

const NOT_A_FAULT = ['allPlaced', 'capacity']
const reasons = computed(() =>
  props.messages
    ? props.messages.map((detail, index) => ({ code: String(index), detail }))
    : (props.checks ?? []).filter((check) => !check.ok && !NOT_A_FAULT.includes(check.code))
)
</script>

<template>
  <div
    v-if="reasons.length"
    class="space-y-0.5 text-xs text-destructive"
    role="alert"
    data-testid="tour-issues"
  >
    <p v-for="reason in reasons" :key="reason.code" class="flex items-start gap-1.5">
      <TriangleAlert class="mt-px h-3.5 w-3.5 shrink-0" /> {{ reason.detail }}
    </p>
  </div>
</template>
