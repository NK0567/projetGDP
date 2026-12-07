<script lang="ts" setup>
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { statusPillClass } from '@/utils/statusPill'
import { useI18n } from 'vue-i18n'
import type { FilterFieldDef } from '@/components/shared/AdvancedFilterPanel.vue'
import type { TableColumn } from '@/components/shared/SortableTableHeader.vue'
import { useListCellFormatters } from '@/composables/useListCellFormatters'
import { useListPage } from '@/composables/useListPage'
import { getListCellDisplay } from '@/utils/listCellDisplay'
import { tourApi } from '../api/tourApi'
import TourStatusPill from '../components/TourStatusPill.vue'
import TourCard from './TourCard.vue'
import TourCreateModal from './TourCreateModal.vue'
import { useTourStore } from '../stores/tourStore'
import type { TourApi, TourSearchColumn, TourStatus } from '../types/tour.types'

const { t } = useI18n()
const store = useTourStore()
const { formatDateTime, formatDate, optionLabel, formatDecimal } = useListCellFormatters()

/* The tabs of the application: « Tournées actives » opens first, « Tournées validées » follows. */
const STATUS_VIEWS = ['active', 'entry', 'dispatched', 'validated', 'confirmed'] as const

const searchColumnOptions = computed<{ value: TourSearchColumn; label: string }[]>(() => [
  { value: 'no,description,depotName,plates', label: t('dispatching.tour.search.all') },
  { value: 'no', label: t('dispatching.tour.col.no') },
  { value: 'description', label: t('dispatching.tour.col.description') },
  { value: 'depotName', label: t('dispatching.tour.col.depotName') },
  { value: 'plates', label: t('dispatching.tour.col.plates') }
])

/* The last column of the list (Figma): what to do next with the tour, by status. */
const ACTION_KEY: Record<string, string> = {
  entry: 'plan',
  dispatched: 'details',
  validated: 'print',
  confirmed: 'details'
}

const tableColumns = computed<TableColumn[]>(() => [
  { sortKey: 'no', label: t('dispatching.tour.col.no'), minW: '110px', cell: 'link' },
  {
    sortKey: 'status',
    label: t('dispatching.tour.col.status'),
    minW: '130px',
    cell: 'badge',
    badgeClass: statusPillClass,
    formatter: optionLabel('tourStatus')
  },
  {
    sortKey: 'createdAt',
    label: t('dispatching.tour.col.createdAt'),
    minW: '150px',
    formatter: formatDateTime
  },
  {
    sortKey: 'validUntil',
    label: t('dispatching.tour.col.validUntil'),
    minW: '130px',
    formatter: formatDate
  },
  { sortKey: 'depotName', label: t('dispatching.tour.col.depotName'), minW: '200px' },
  { sortKey: 'description', label: t('dispatching.tour.col.description'), minW: '240px' },
  {
    sortKey: 'loadingDate',
    label: t('dispatching.tour.col.loadingDate'),
    minW: '120px',
    formatter: formatDate
  },
  { sortKey: 'createdBy', label: t('dispatching.tour.col.createdBy'), minW: '120px' },
  { sortKey: 'region', label: t('dispatching.tour.col.region'), minW: '150px' },
  {
    sortKey: 'requestCount',
    label: t('dispatching.tour.col.requestCount'),
    minW: '110px',
    align: 'right'
  },
  {
    sortKey: 'vehicleCount',
    label: t('dispatching.tour.col.vehicleCount'),
    minW: '110px',
    align: 'right'
  },
  { sortKey: 'plates', label: t('dispatching.tour.col.plates'), minW: '180px' },
  {
    sortKey: 'quantityL',
    label: t('dispatching.tour.col.quantityL'),
    minW: '130px',
    align: 'right',
    formatter: formatDecimal
  },
  {
    sortKey: 'capacityL',
    label: t('dispatching.tour.col.capacityL'),
    minW: '130px',
    align: 'right',
    defaultHidden: true,
    formatter: formatDecimal
  },
  {
    sortKey: 'modifiedAt',
    label: t('common.audit.modifiedAt'),
    minW: '150px',
    defaultHidden: true,
    formatter: formatDateTime
  },
  {
    sortKey: 'modifiedBy',
    label: t('common.audit.modifiedBy'),
    minW: '110px',
    defaultHidden: true
  },
  {
    sortKey: 'statusRank',
    field: 'status',
    label: t('dispatching.tour.col.action'),
    minW: '170px'
  }
])

const filterDefs: FilterFieldDef[] = [
  {
    field: 'status',
    labelKey: 'dispatching.tour.col.status',
    valueType: 'string',
    kind: 'option',
    optionsKey: 'tourStatus'
  },
  {
    field: 'loadingDate',
    labelKey: 'dispatching.tour.col.loadingDate',
    valueType: 'date',
    kind: 'date'
  },
  {
    field: 'orderNos',
    labelKey: 'dispatching.tour.col.orderNos',
    valueType: 'string',
    kind: 'text'
  }
]

const detailKeys = [
  'status',
  'depotName',
  'loadingDate',
  'requestCount',
  'vehicleCount',
  'quantityL'
]
const detailColumns = computed(() =>
  detailKeys
    .map((key) => tableColumns.value.find((column) => column.sortKey === key))
    .filter((column): column is TableColumn => !!column)
)
function detailValue(item: TourApi, column: TableColumn): string {
  return getListCellDisplay(
    (item as unknown as Record<string, unknown>)[column.sortKey],
    item,
    column
  )
}

const {
  canInsert,
  showFilterPanel,
  appliedFilterCount,
  showDetailsPanel,
  hideListContent,
  showCardActions,
  canViewSelected,
  canEditSelected,
  openSelectedView,
  openSelectedEdit,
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
  showCreateModal,
  showCreateSuccess,
  openCreateModal,
  onCreated,
  createFromCard,
  onSort,
  onSearchColumnChange,
  onUpdateUserFilters,
  onReorderColumns
} = useListPage<TourApi, TourSearchColumn>({
  tableId: 'dispatching-tours-v3',
  feature: 'DISPATCHTOUR',
  store,
  columns: tableColumns,
  filterDefs,
  exportFileBaseName: 'tours',
  exportApi: tourApi.exportExcel
})

/* The sub-lists of the list: the status views of the toolbar, in sync with the filter. */
const listViewOptions = computed(() => [
  { value: 'all', label: t('dispatching.tour.view.all') },
  ...STATUS_VIEWS.map((status) => ({
    value: status,
    label: t(`dispatching.tour.view.${status}`)
  }))
])
const VIEW_FIELDS = ['status', 'tab']
const listView = computed(() => {
  const tab = store.userFilters.find((filter) => filter.field === 'tab')?.value as
    | string
    | undefined
  if (tab === 'active') return 'active'
  return (
    (store.userFilters.find((filter) => filter.field === 'status')?.value as string | undefined) ??
    'all'
  )
})
function setListView(value: string) {
  const others = store.userFilters.filter((filter) => !VIEW_FIELDS.includes(filter.field))
  const view =
    value === 'all'
      ? []
      : value === 'active'
        ? [{ field: 'tab', valueType: 'string' as const, value: 'active' }]
        : [{ field: 'status', valueType: 'string' as const, value }]
  onUpdateUserFilters([...others, ...view])
}
/* « Tournées actives » is the tab that opens by default; a view chosen before stays as it was. */
const route = useRoute()
/* Coming from an order (« Tournées »): the list opens narrowed to the tours that carry it, all
 * views together; otherwise a filter left by an earlier visit is dropped. */
onMounted(() => {
  const order = typeof route.query.order === 'string' ? route.query.order : ''
  const others = store.userFilters.filter(
    (filter) => filter.field !== 'orderNos' && (!order || !VIEW_FIELDS.includes(filter.field))
  )
  if (order) {
    onUpdateUserFilters([
      ...others,
      { field: 'orderNos', valueType: 'string' as const, value: order }
    ])
    return
  }
  if (others.length !== store.userFilters.length) onUpdateUserFilters(others)
  if (!others.some((filter) => VIEW_FIELDS.includes(filter.field))) setListView('active')
})
</script>

<template>
  <div class="h-full flex flex-col bg-white">
    <template v-if="!hideListContent">
      <ListPageToolbar
        :title="t('dispatching.tour.title')"
        :exporting="exporting"
        :show-filter-panel="showFilterPanel"
        :applied-filter-count="appliedFilterCount"
        :show-export-excel="canExport"
        :export-excel="exportToExcel"
        :show-details-panel="showDetailsPanel"
        :show-create="canInsert"
        :show-card-actions="showCardActions"
        :can-view-selected="canViewSelected"
        :can-edit-selected="canEditSelected"
        :list-view-options="listViewOptions"
        :list-view="listView"
        :search-column="store.searchColumn"
        :search-query="store.searchQuery"
        :column-options="searchColumnOptions"
        :search-loading="store.loading"
        @toggle-filter="showFilterPanel = !showFilterPanel"
        @toggle-details="showDetailsPanel = !showDetailsPanel"
        @create="openCreateModal"
        @view="openSelectedView"
        @edit="openSelectedEdit"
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
        :loading-text="t('dispatching.tour.loadingList')"
        :items="store.items"
        row-key="no"
        :selected-item="store.selectedItem"
        :error="store.error"
        :search-query="store.searchQuery"
        :no-results-message="
          canInsert ? t('dispatching.tour.emptyCreate') : t('dispatching.tour.empty')
        "
        :no-search-results-message="
          t('dispatching.tour.noSearchResults', { query: store.searchQuery })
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
        @select-item="(item) => store.selectItem(item as TourApi)"
        @row-dblclick="(item) => openFromList((item as TourApi).no)"
        @primary-cell-click="(_item, value) => openFromList(String(value))"
      >
        <template #cell-status="{ value }">
          <TourStatusPill :status="value as TourStatus" />
        </template>
        <template #cell-statusRank="{ item, value }">
          <button
            type="button"
            class="text-left text-xs text-primary hover:underline bg-transparent border-0 cursor-pointer p-0"
            :data-testid="`tour-action-${(item as TourApi).no}`"
            @click.stop="openFromList((item as TourApi).no)"
          >
            {{ t(`dispatching.tour.action.${ACTION_KEY[String(value)] ?? 'details'}`) }}
          </button>
        </template>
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
                    {{ t('dispatching.tour.col.description') }}
                  </p>
                  <p class="font-semibold text-primary">{{ store.selectedItem.description }}</p>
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
              <button
                v-if="canEditSelected"
                type="button"
                class="flex-1 px-3 py-2 border border-border text-card-foreground text-sm rounded hover:bg-accent transition font-medium"
                @click="openSelectedEdit"
              >
                {{ t('common.edit') }}
              </button>
            </template>
          </ListDetailsPanel>
        </template>
      </ListPageLayout>
    </template>

    <TourCard
      v-if="showCard && cardNo"
      :key="`${cardNo}-${cardOpenMode}`"
      :tour-no="cardNo"
      :initial-open-mode="cardOpenMode"
      :show-create-success="showCreateSuccess"
      @close="closeCard"
      @create="createFromCard"
    />
    <TourCreateModal v-if="showCreateModal" @close="showCreateModal = false" @created="onCreated" />
  </div>
</template>
