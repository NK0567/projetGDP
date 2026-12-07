<script lang="ts" setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download, Funnel, Info, LayoutList } from '@lucide/vue'

/**
 * The corner of a list inside the tour card, as in the reference design: a classic search input on
 * the left; filter, columns, export and information on the right, then the add button of the list
 * (slot). The same one serves the orders and the trucks.
 */
defineProps<{
  filterOpen: boolean
  columns: { key: string; label: string }[]
  hidden: string[]
  infoLines: string[]
  canExport: boolean
  testidPrefix: string
}>()
const search = defineModel<string>('search', { default: '' })
const emit = defineEmits<{
  'update:filterOpen': [open: boolean]
  toggleColumn: [key: string]
  export: []
}>()

const { t } = useI18n()
const columnsOpen = ref(false)
const infoOpen = ref(false)
const iconButton =
  'cursor-pointer flex h-8 w-8 items-center justify-center rounded text-muted-foreground transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40'
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <input
      v-model="search"
      type="search"
      class="w-full max-w-xs rounded border border-border bg-card px-3 py-1.5 text-sm"
      :placeholder="t('common.search')"
      :data-testid="`${testidPrefix}-search`"
    />
    <div class="relative ml-auto flex items-center gap-1">
      <button
        type="button"
        :class="[iconButton, filterOpen ? 'bg-accent text-primary' : '']"
        :title="t('dispatching.tour.filterRequests')"
        :aria-label="t('dispatching.tour.filterRequests')"
        :data-testid="`${testidPrefix}-filter`"
        @click="emit('update:filterOpen', !filterOpen)"
      >
        <Funnel class="h-4 w-4" />
      </button>
      <button
        type="button"
        :class="[iconButton, columnsOpen ? 'bg-accent text-primary' : '']"
        :title="t('dispatching.tour.columns')"
        :aria-label="t('dispatching.tour.columns')"
        :data-testid="`${testidPrefix}-columns`"
        @click="columnsOpen = !columnsOpen"
      >
        <LayoutList class="h-4 w-4" />
      </button>
      <button
        type="button"
        :class="iconButton"
        :title="t('dispatching.tour.exportRequests')"
        :aria-label="t('dispatching.tour.exportRequests')"
        :disabled="!canExport"
        :data-testid="`${testidPrefix}-export`"
        @click="emit('export')"
      >
        <Download class="h-4 w-4" />
      </button>
      <button
        type="button"
        :class="[iconButton, infoOpen ? 'bg-accent text-primary' : '']"
        :title="t('dispatching.tour.requestsInfo')"
        :aria-label="t('dispatching.tour.requestsInfo')"
        :data-testid="`${testidPrefix}-info`"
        @click="infoOpen = !infoOpen"
      >
        <Info class="h-4 w-4" />
      </button>
      <slot name="add" />
      <ul
        v-if="columnsOpen"
        class="absolute right-0 top-full z-20 mt-1 w-52 rounded border border-border bg-card py-1 text-sm shadow-md"
        :data-testid="`${testidPrefix}-columns-menu`"
      >
        <li v-for="column in columns" :key="column.key">
          <label class="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-accent">
            <input
              type="checkbox"
              class="h-4 w-4 accent-primary"
              :checked="!hidden.includes(column.key)"
              @change="emit('toggleColumn', column.key)"
            />
            {{ column.label }}
          </label>
        </li>
      </ul>
      <div
        v-if="infoOpen"
        class="absolute right-0 top-full z-20 mt-1 w-60 rounded border border-border bg-card p-3 text-sm shadow-md"
        :data-testid="`${testidPrefix}-info-panel`"
      >
        <p
          v-for="(line, index) in infoLines"
          :key="index"
          :class="index ? 'text-muted-foreground' : ''"
        >
          {{ line }}
        </p>
      </div>
    </div>
  </div>
</template>
