<script lang="ts" setup>
import { computed, ref, useSlots, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TableColumn } from '@/components/shared/SortableTableHeader.vue'
import ListSearch from '@/components/shared/ListSearch.vue'
import PaginationBar from '@/components/shared/PaginationBar.vue'

/**
 * A list inside a record, shown like the main lists (same header, sortable columns) and
 * narrowed without leaving the record: a search over what is displayed (started by the magnifier)
 * and, for the columns marked `filter`, a choice among the values present. From three elements
 * the search and the pagination appear; a shorter list shows neither. The same component serves the
 * order lines, the sales orders and the trucks of a tour.
 */
export interface SubListColumn extends TableColumn {
  /** Offers a choice among the values of this column. */
  filter?: boolean
}

type Row = Record<string, unknown>

const props = withDefaults(
  defineProps<{
    rows: readonly Row[]
    columns: SubListColumn[]
    rowKey: string | ((row: Row, index: number) => string)
    emptyText: string
    /** The search and the pagination appear from this many elements (more than two). */
    filterFrom?: number
    /** Number of elements before any narrowing made outside the list (the default is `rows`). */
    knownCount?: number
    /** Columns can be sorted by their header (off for a list whose cells are being typed in). */
    sortable?: boolean
    /** Rows open something on click (the row-click event is sent). */
    clickable?: boolean
    initialSort?: { key: string; direction: 'ASC' | 'DESC' } | null
    rowClass?: (row: Row) => string
  }>(),
  {
    filterFrom: 3,
    knownCount: undefined,
    sortable: true,
    clickable: false,
    initialSort: null,
    rowClass: undefined
  }
)
const emit = defineEmits<{ 'row-click': [row: Row] }>()
const slots = useSlots()

const { t } = useI18n()
const query = ref('')
const choices = ref<Record<string, string>>({})
const sortBy = ref<string | null>(props.initialSort?.key ?? null)
const sortDirection = ref<'ASC' | 'DESC'>(props.initialSort?.direction ?? 'ASC')

const keyOf = (row: Row, index: number) =>
  typeof props.rowKey === 'function' ? props.rowKey(row, index) : String(row[props.rowKey])

const valueOf = (row: Row, column: SubListColumn) => row[column.field ?? column.sortKey]

/** What the user reads in the cell: the search and the choices work on that. */
function textOf(row: Row, column: SubListColumn): string {
  const value = valueOf(row, column)
  if (column.formatter) return column.formatter(value, row)
  return value === null || value === undefined || value === '' ? '-' : String(value)
}

const filterColumns = computed(() => props.columns.filter((column) => column.filter))
const optionsOf = (column: SubListColumn) =>
  [...new Set(props.rows.map((row) => textOf(row, column)))].sort((a, b) => a.localeCompare(b))

const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  const kept = props.rows.filter((row) => {
    for (const column of filterColumns.value) {
      const wanted = choices.value[column.sortKey]
      if (wanted && textOf(row, column) !== wanted) return false
    }
    if (!q) return true
    return props.columns.some((column) => textOf(row, column).toLowerCase().includes(q))
  })
  const column = props.columns.find((item) => item.sortKey === sortBy.value)
  if (!column) return kept
  const sign = sortDirection.value === 'ASC' ? 1 : -1
  return [...kept].sort((a, b) => {
    const left = valueOf(a, column)
    const right = valueOf(b, column)
    if (typeof left === 'number' && typeof right === 'number') return (left - right) * sign
    return (
      String(left ?? '').localeCompare(String(right ?? ''), undefined, { numeric: true }) * sign
    )
  })
})

const total = computed(() => props.knownCount ?? props.rows.length)
const searchable = computed(() => total.value >= props.filterFrom)

/* Pages: shown only with the search, so a list of one or two elements is displayed in full. */
const page = ref(1)
const limit = ref(5)
const pageCount = computed(() => Math.max(1, Math.ceil(shown.value.length / limit.value)))
const paged = computed(() => {
  const current = Math.min(page.value, pageCount.value)
  return shown.value.slice((current - 1) * limit.value, current * limit.value)
})
function setLimit(value: number) {
  limit.value = value
  page.value = 1
}
watch([query, choices, sortBy, sortDirection], () => (page.value = 1), { deep: true })
/** Shows the last page, for a line that has just been added. */
function showLastPage() {
  page.value = pageCount.value
}
defineExpose({ showLastPage })

const active = computed(
  () => !!query.value || Object.values(choices.value).some((value) => !!value)
)
function clear() {
  query.value = ''
  choices.value = {}
}
function onSort(key: string, direction: 'ASC' | 'DESC') {
  if (!props.sortable || key === '__actions' || key === '__leading') return
  sortBy.value = key
  sortDirection.value = direction
}

/* Read at each render: the actions slot may appear later (a list that becomes editable). */
const hasActions = () => !!slots.actions
const hasLeading = () => !!slots.leading
/* The actions column has an empty header so that the borders line up. */
const headerColumns = (): TableColumn[] => [
  ...(hasLeading() ? [{ sortKey: '__leading', label: '' }] : []),
  ...props.columns,
  ...(hasActions() ? [{ sortKey: '__actions', label: '' }] : [])
]
const columnCount = () => props.columns.length + (hasActions() ? 1 : 0) + (hasLeading() ? 1 : 0)
const cellClass = 'px-2 py-1.5 text-card-foreground min-w-0 text-xs lg:text-sm align-top'
</script>

<template>
  <div class="min-w-0">
    <div v-if="searchable || $slots.toolbar" class="flex flex-wrap items-center gap-2 mb-2">
      <template v-if="searchable">
        <ListSearch v-model="query" />
        <select
          v-for="column in filterColumns"
          :key="column.sortKey"
          v-model="choices[column.sortKey]"
          class="h-8 px-2 text-sm border border-border rounded bg-background max-w-56"
          :aria-label="column.label"
        >
          <option :value="undefined">{{ column.label }} · {{ t('common.subList.all') }}</option>
          <option v-for="option in optionsOf(column)" :key="option" :value="option">
            {{ option }}
          </option>
        </select>
        <button
          v-if="active"
          type="button"
          class="cursor-pointer h-8 px-2 text-xs text-muted-foreground hover:text-card-foreground"
          @click="clear"
        >
          {{ t('common.subList.clear') }}
        </button>
      </template>
      <span class="ml-auto flex items-center gap-2">
        <slot name="toolbar" />
      </span>
    </div>
    <div class="border border-border rounded overflow-x-auto">
      <table class="w-full text-sm">
        <SortableTableHeader
          :columns="headerColumns()"
          :sort-by="sortBy"
          :sort-direction="sortDirection"
          :sortable="sortable"
          @sort="onSort"
        />
        <tbody class="divide-y divide-border">
          <tr v-if="!shown.length">
            <td :colspan="columnCount()" class="px-3 py-4 text-sm text-muted-foreground">
              {{ total ? t('common.subList.noMatch') : emptyText }}
            </td>
          </tr>
          <tr
            v-for="(row, index) in paged"
            :key="keyOf(row, index)"
            class="transition-colors"
            :class="[clickable ? 'cursor-pointer hover:bg-accent' : '', rowClass?.(row) ?? '']"
            @click="clickable && emit('row-click', row)"
          >
            <td v-if="hasLeading()" class="w-10 px-3 py-2" @click.stop>
              <slot name="leading" :row="row" />
            </td>
            <td
              v-for="column in columns"
              :key="column.sortKey"
              :class="[cellClass, column.align === 'right' ? 'text-right tabular-nums' : '']"
            >
              <slot
                :name="`cell-${column.sortKey}`"
                :row="row"
                :value="valueOf(row, column)"
                :text="textOf(row, column)"
              >
                {{ textOf(row, column) }}
              </slot>
            </td>
            <td v-if="hasActions()" class="px-2 py-1 text-right whitespace-nowrap" @click.stop>
              <slot name="actions" :row="row" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <PaginationBar
      v-if="searchable"
      :page="Math.min(page, pageCount)"
      :total-pages="pageCount"
      :total="shown.length"
      :limit="limit"
      :page-size-options="[5, 10, 20]"
      @update:page="page = $event"
      @update:limit="setLimit"
    />
  </div>
</template>
