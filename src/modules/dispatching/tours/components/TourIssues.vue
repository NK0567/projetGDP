<script lang="ts" setup>
import { computed } from 'vue'
import type { TourCheck } from '../types/tour.types'

/**
 * The reason a tour cannot go on (meeting of 7 December): a red message instead of the list of
 * checks. What is still to load and a capacity that does not cover everything are not faults: a
 * partial delivery is allowed, the rest waits for another tour.
 */
const props = defineProps<{ checks: TourCheck[] }>()

const NOT_A_FAULT = ['allPlaced', 'capacity']
const reasons = computed(() =>
  props.checks.filter((check) => !check.ok && !NOT_A_FAULT.includes(check.code))
)
</script>

<template>
  <div
    v-if="reasons.length"
    class="rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive space-y-1"
    role="alert"
    data-testid="tour-issues"
  >
    <p v-for="reason in reasons" :key="reason.code">{{ reason.detail }}</p>
  </div>
</template>
