<script lang="ts" setup>
import { computed, onMounted } from 'vue'
import { statusPillClass } from '@/utils/statusPill'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import type { FilterFieldDef } from '@/components/shared/AdvancedFilterPanel.vue'
import type { TableColumn } from '@/components/shared/SortableTableHeader.vue'
import { useListCellFormatters } from '@/composables/useListCellFormatters'
import { formatNumber } from '@/utils/format'
import { useListPage } from '@/composables/useListPage'
import { getListCellDisplay } from '@/utils/listCellDisplay'
import { bonApi } from '../api/bonApi'
import { useBonStore } from '../stores/bonStore'
import type { BonApi, BonSearchColumn } from '../types/bon.types'
import BonCard from './BonCard.vue'

const { t } = useI18n()
const route = useRoute()
const store = useBonStore()
const { formatDateTime, optionLabel, formatDecimal } = useListCellFormatters()

const STATUS_VIEWS = ['issued', 'confirmed', 'cancelled'] as const

const searchColumnOptions = computed<{ value: BonSearchColumn; label: string }[]>(() => [
  { value: 'no,tourNo,plate,driverName,products', label: t('dispatching.bon.search.all') },
  { value: 'no', label: t('dispatching.bon.col.no') },
  { value: 'tourNo', label: t('dispatching.bon.col.tourNo') },
  { value: 'plate', label: t('dispatching.bon.col.plate') },
  { value: 'driverName', label: t('dispatching.bon.col.driverName') },
  { value: 'products', label: t('dispatching.bon.col.products') }
])

const tableColumns = computed<TableColumn[]>(() => [
  { sortKey: 'no', label: t('dispatching.bon.col.no'), minW: '120px', cell: 'link' },
  {
    sortKey: 'status',
    label: t('dispatching.bon.col.status'),
    minW: '130px',
    cell: 'badge',
    badgeClass: statusPillClass,
    formatter: optionLabel('bonStatus')
  },
  {
    sortKey: 'kind',
    label: t('dispatching.bon.col.kind'),
    minW: '150px',
    formatter: optionLabel('bonKind')
  },
  { sortKey: 'tourNo', label: t('dispatching.bon.col.tourNo'), minW: '120px' },
  { sortKey: 'plate', label: t('dispatching.bon.col.plate'), minW: '130px' },
  { sortKey: 'trailerPlate', label: t('dispatching.bon.col.trailerPlate'), minW: '130px' },
  { sortKey: 'driverName', label: t('dispatching.bon.col.driverName'), minW: '180px' },
  { sortKey: 'depotName', label: t('dispatching.bon.col.depotName'), minW: '200px' },
  { sortKey: 'products', label: t('dispatching.bon.col.products'), minW: '180px' },
  {
    sortKey: 'litres',
    label: t('dispatching.bon.col.litres'),
    minW: '110px',
    align: 'right',
    formatter: formatDecimal
  },
  {
    sortKey: 'plannedDeparture',
    label: t('dispatching.bon.col.plannedDeparture'),
    minW: '160px',
    defaultHidden: true,
    formatter: formatDateTime
  },
  { sortKey: 'documentRef', label: t('dispatching.bon.bslNo'), minW: '130px', defaultHidden: true }
])

const filterDefs: FilterFieldDef[] = [
  {
    field: 'status',
    labelKey: 'dispatching.bon.col.status',
    valueType: 'string',
    kind: 'option',
    optionsKey: 'bonStatus'
  },
  {
    field: 'kind',
    labelKey: 'dispatching.bon.col.kind',
    valueType: 'string',
    kind: 'option',
    optionsKey: 'bonKind'
  },
  { field: 'tourNo', labelKey: 'dispatching.bon.col.tourNo', valueType: 'string', kind: 'text' },
  { field: 'requestNos', labelKey: 'dispatching.bon.order', valueType: 'string', kind: 'text' }
]

const detailKeys = ['status', 'kind', 'tourNo', 'plate', 'driverName', 'litres']
const detailColumns = computed(() =>
  detailKeys
    .map((key) => tableColumns.value.find((column) => column.sortKey === key))
    .filter((column): column is TableColumn => !!column)
)
function detailValue(item: BonApi, column: TableColumn): string {
  return getListCellDisplay(
    (item as unknown as Record<string, unknown>)[column.sortKey],
    item,
    column
  )
}

const {
  showFilterPanel,
  appliedFilterCount,
  showDetailsPanel,
  hideListContent,
  showCardActions,
  canViewSelected,
  openSelectedView,
  openFromList,
  visibleColumns,
  orderSortKeys,
  visibleSortKeys,
  pinnedSortKeys,
  stickyColumnCount,
  isColumnVisible,
  isColumnPinned,
  setColumnVisible,
  setColumnPinned,
  setColumnOrder,
  setColumnWidth,
  resetPreferences,
  filterFields,
  exportToExcel,
  exporting,
  exportError,
  canExport,
  cardNo,
  showCard,
  cardOpenMode,
  closeCard,
  showCreateSuccess,
  createFromCard,
  onSort,
  onSearchColumnChange,
  onUpdateUserFilters,
  onReorderColumns
} = useListPage<BonApi, BonSearchColumn>({
  tableId: 'dispatching-bons-v2',
  feature: 'DISPATCHBON',
  store,
  columns: tableColumns,
  filterDefs,
  exportFileBaseName: 'bons',
  exportApi: bonApi.exportExcel
})

const listViewOptions = computed(() => [
  { value: 'all', label: t('dispatching.bon.view.all') },
  ...STATUS_VIEWS.map((status) => ({
    value: status,
    label: t(`dispatching.bon.view.${status}`)
  }))
])
const listView = computed(
  () =>
    (store.userFilters.find((filter) => filter.field === 'status')?.value as string | undefined) ??
    'all'
)
function setListView(value: string) {
  const others = store.userFilters.filter((filter) => filter.field !== 'status')
  onUpdateUserFilters(
    value === 'all' ? others : [...others, { field: 'status', valueType: 'string', value }]
  )
}

/* Coming from a tour (« Voir les bons »): the list opens narrowed to that tour. */
onMounted(() => {
  const tour = typeof route.query.tour === 'string' ? route.query.tour : ''
  const order = typeof route.query.order === 'string' ? route.query.order : ''
  const extra = [
    ...(tour ? [{ field: 'tourNo', valueType: 'string' as const, value: tour }] : []),
    ...(order ? [{ field: 'requestNos', valueType: 'string' as const, value: order }] : [])
  ]
  const open = typeof route.query.open === 'string' ? route.query.open : ''
  if (open) openFromList(open)
  if (!extra.length) return
  const fields = extra.map((filter) => filter.field)
  onUpdateUserFilters([
    ...store.userFilters.filter((filter) => !fields.includes(filter.field)),
    ...extra
  ])
})
</script>

<template>
  <div class="h-full flex flex-col bg-white">
    <template v-if="!hideListContent">
      <ListPageToolbar
        :title="t('dispatching.bon.title')"
        :exporting="exporting"
        :show-filter-panel="showFilterPanel"
        :applied-filter-count="appliedFilterCount"
        :show-export-excel="canExport"
        :export-excel="exportToExcel"
        :show-details-panel="showDetailsPanel"
        :show-create="false"
        :show-card-actions="showCardActions"
        :can-view-selected="canViewSelected"
        :can-edit-selected="false"
        :list-view-options="listViewOptions"
        :list-view="listView"
        :search-column="store.searchColumn"
        :search-query="store.searchQuery"
        :column-options="searchColumnOptions"
        :search-loading="store.loading"
        @toggle-filter="showFilterPanel = !showFilterPanel"
        @toggle-details="showDetailsPanel = !showDetailsPanel"
        @view="openSelectedView"
        @search="store.search"
        @clear="store.clearSearch()"
        @update:search-column="onSearchColumnChange"
        @update:list-view="setListView"
      >
        <template #column-picker>
          <TableColumnPicker
            :all-columns="tableColumns"
            :order-sort-keys="orderSortKeys"
            :visible-sort-keys="visibleSortKeys"
            :pinned-sort-keys="pinnedSortKeys"
            :is-column-visible="isColumnVisible"
            :is-column-pinned="isColumnPinned"
            :set-column-visible="setColumnVisible"
            :set-column-pinned="setColumnPinned"
            :set-column-order="setColumnOrder"
            :reset-preferences="resetPreferences"
          />
        </template>
      </ListPageToolbar>

      <FormAlerts class="mx-4" :error="exportError" @clear:error="exportError = null" />

      <ListPageLayout
        :filter-panel-open="showFilterPanel"
        :table-columns="visibleColumns"
        :sticky-column-count="stickyColumnCount"
        :resizable="true"
        :reorderable="true"
        :on-reorder-columns="onReorderColumns"
        :sort-by="store.sortBy"
        :sort-direction="store.sortDirection"
        :loading="store.loading"
        :loading-text="t('dispatching.bon.loadingList')"
        :items="store.items"
        row-key="no"
        :selected-item="store.selectedItem"
        :error="store.error"
        :search-query="store.searchQuery"
        :no-results-message="t('dispatching.bon.empty')"
        :no-search-results-message="
          t('dispatching.bon.noSearchResults', { query: store.searchQuery })
        "
        :page="store.pagination.page"
        :total-pages="store.pagination.totalPages"
        :total="store.pagination.total"
        :limit="store.pagination.limit"
        :show-details-panel="showDetailsPanel && !!store.selectedItem"
        @close-filter="showFilterPanel = false"
        @reset-filters="store.resetFilters()"
        @sort="onSort"
        @update:width="setColumnWidth"
        @update:page="store.changePage"
        @update:limit="store.changeLimit"
        @select-item="(item) => store.selectItem(item as BonApi)"
        @row-dblclick="(item) => openFromList((item as BonApi).no)"
        @primary-cell-click="(_item, value) => openFromList(String(value))"
      >
        <template #filter-panel>
          <AdvancedFilterPanel
            :fields="filterFields"
            :model-value="store.userFilters"
            @update:model-value="onUpdateUserFilters"
          />
        </template>
        <template #details-panel>
          <ListDetailsPanel v-if="store.selectedItem" :record-no="store.selectedItem.no">
            <template #details>
              <div class="px-4 py-4 space-y-4 flex-1 overflow-y-auto text-sm">
                <div>
                  <p class="text-xs text-muted-foreground font-semibold mb-1">
                    {{ t('dispatching.bon.col.products') }}
                  </p>
                  <p class="font-semibold text-primary">
                    {{ store.selectedItem.products }} ·
                    {{ formatNumber(store.selectedItem.litres) }} L
                  </p>
                </div>
                <dl class="grid grid-cols-2 gap-x-3 gap-y-2">
                  <template v-for="column in detailColumns" :key="column.sortKey">
                    <dt class="text-xs text-muted-foreground">{{ column.label }}</dt>
                    <dd class="text-right font-medium text-card-foreground">
                      {{ detailValue(store.selectedItem, column) }}
                    </dd>
                  </template>
                </dl>
              </div>
            </template>
            <template #footer>
              <button
                v-if="canViewSelected"
                type="button"
                class="flex-1 px-3 py-2 bg-primary text-primary-foreground text-sm rounded hover:opacity-90 transition font-medium"
                @click="openSelectedView"
              >
                {{ t('common.view') }}
              </button>
            </template>
          </ListDetailsPanel>
        </template>
      </ListPageLayout>
    </template>

    <BonCard
      v-if="showCard && cardNo"
      :key="`${cardNo}-${cardOpenMode}`"
      :bon-no="cardNo"
      :initial-open-mode="cardOpenMode"
      :show-create-success="showCreateSuccess"
      @close="closeCard"
      @create="createFromCard"
    />
  </div>
</template>
