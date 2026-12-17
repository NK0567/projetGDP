<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SubListColumn } from '@/components/shared/RecordSubList.vue'
import { formatDateTime } from '@/utils/format'
import type { TourEventApi } from '../types/tour.types'

const props = defineProps<{ events: TourEventApi[] }>()

const { t } = useI18n()

const rows = computed(() => props.events.map((event, index) => ({ ...event, index })))
const columns = computed<SubListColumn[]>(() => [
  {
    sortKey: 'at',
    label: t('dispatching.tour.history.at'),
    formatter: (v) => formatDateTime(String(v))
  },
  {
    sortKey: 'kind',
    label: t('dispatching.tour.history.kind'),
    formatter: (v) => t(`dispatching.tour.history.${String(v)}`),
    filter: true
  },
  { sortKey: 'detail', label: t('dispatching.tour.history.detail') },
  { sortKey: 'by', label: t('dispatching.tour.history.by'), filter: true }
])
</script>

<template>
  <RecordSubList
    :rows="rows"
    :columns="columns"
    :row-key="(row: Record<string, unknown>) => `${row.at}-${row.kind}-${row.index}`"
    :empty-text="t('dispatching.tour.history.empty')"
    :initial-sort="{ key: 'at', direction: 'DESC' }"
    data-testid="tour-history"
  />
</template>
