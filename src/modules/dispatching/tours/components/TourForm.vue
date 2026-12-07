<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PenLine, Plus, Trash2 } from '@lucide/vue'
import type { SubListColumn } from '@/components/shared/RecordSubList.vue'
import { useEntityForm, type FormValidationError } from '@/composables/useEntityForm'
import { useFormValidationUi } from '@/composables/useFormValidationUi'
import { useReferenceStore } from '@/stores/referenceStore'
import { useUserStore } from '@/stores/user'
import PaginationBar from '@/components/shared/PaginationBar.vue'
import TourListToolbar from './TourListToolbar.vue'
import TourAddRequestsDialog from './TourAddRequestsDialog.vue'
import TourIssues from './TourIssues.vue'
import { formatDate, formatNumber } from '@/utils/format'
import { tourService } from '../services/tourService'
import type { TourApi, TourOptionsApi, TourVehicleInput } from '../types/tour.types'

const props = withDefaults(
  defineProps<{
    initialData?: Partial<TourApi>
    disabled?: boolean
    isNew?: boolean
    validationErrors?: string[]
  }>(),
  { initialData: () => ({}), disabled: false, isNew: false, validationErrors: () => [] }
)

const { t } = useI18n()
const options = ref<TourOptionsApi | null>(null)

const copyVehicle = (vehicle: TourVehicleInput): TourVehicleInput => ({
  vehicleNo: vehicle.vehicleNo,
  trailerNo: vehicle.trailerNo,
  driverNo: vehicle.driverNo,
  routeTemplateNo: vehicle.routeTemplateNo ?? null,
  departureTime: vehicle.departureTime ?? '06:00'
})

const { draft, isRequired, expose } = useEntityForm({
  initialData: () => ({
    ...props.initialData,
    ...(props.initialData.vehicles ? { vehicles: props.initialData.vehicles.map(copyVehicle) } : {})
  }),
  empty: () => ({
    description: '',
    depotSiteNo: '',
    loadingDate: new Date().toISOString().slice(0, 10),
    validUntil: null as string | null,
    region: '',
    requestNos: [] as string[],
    pumpRequestNos: [] as string[],
    vehicles: [] as TourVehicleInput[]
  }),
  required: ['depotSiteNo', 'loadingDate'],
  labelOf: (field) => t(`dispatching.tour.${field === 'depotSiteNo' ? 'depot' : field}`),
  validate: (values) => {
    const errors: FormValidationError[] = []
    if (values.vehicles.some((vehicle) => !vehicle.vehicleNo)) {
      errors.push({ fieldKey: 'vehicles', label: t('dispatching.tour.vehicles') })
    }
    return errors
  }
})

const expandedSections = ref({
  general: true,
  requests: true,
  vehicles: true,
  audit: false
})
const { hasValidationError } = useFormValidationUi({
  validationErrors: () => props.validationErrors,
  expandedSections,
  fieldSections: { depotSiteNo: 'general', loadingDate: 'general', vehicles: 'vehicles' },
  fieldValues: () => ({ ...draft })
})

async function loadOptions() {
  try {
    options.value = await tourService.options(props.initialData.no)
    if (props.isNew && !draft.depotSiteNo) draft.depotSiteNo = options.value.depots[0]?.no ?? ''
  } catch {
    options.value = null
  }
}
onMounted(loadOptions)

/* ---- Commandes de vente: the list of the tour, filled by selection ---- */
type RequestRow = TourOptionsApi['requests'][number]
const knownRequests = computed<RequestRow[]>(() => {
  const fromOptions = options.value?.requests ?? []
  const known = new Map(fromOptions.map((request) => [request.no, request]))
  for (const line of props.initialData.requestLines ?? []) {
    if (!known.has(line.requestNo)) {
      known.set(line.requestNo, {
        no: line.requestNo,
        recipientName: line.recipientName,
        deliveryPointName: line.deliveryPointName,
        region: '',
        desiredDate: line.desiredDate,
        quantityL: line.quantity,
        status: 'pending',
        summary: `${line.productName} ${formatNumber(line.quantity)} ${line.unit}`
      })
    }
  }
  return [...known.values()]
})
/* The orders are optional and can be chosen at creation or later. The list
 * shows only the orders of the tour; « Ajouter une commande » opens the window to pick more, and a
 * trash icon in front of each one removes it. */
const listed = computed<RequestRow[]>(() =>
  draft.requestNos
    .map((no) => knownRequests.value.find((request) => request.no === no))
    .filter((request): request is RequestRow => !!request)
)
const addable = computed<RequestRow[]>(() =>
  (options.value?.requests ?? []).filter(
    (request) =>
      !draft.requestNos.includes(request.no) &&
      (!draft.region || !request.region || request.region === draft.region)
  )
)
const adding = ref(false)
function addRequests(nos: string[]) {
  draft.requestNos = [...draft.requestNos, ...nos.filter((no) => !draft.requestNos.includes(no))]
  adding.value = false
}
/* Search, filter, columns, export and information of the list of orders. */
const requestSearch = ref('')
const showRequestFilter = ref(false)
const filterRecipient = ref('')
const filterPoint = ref('')
const filterProduct = ref('')
const hiddenColumns = ref<string[]>([])
const requestColumns = computed(() => [
  { key: 'pump', label: t('dispatching.tour.col.pump') },
  { key: 'desiredDate', label: t('dispatching.tour.col.desiredDate') },
  { key: 'recipient', label: t('dispatching.tour.col.recipient') },
  { key: 'deliveryPoint', label: t('dispatching.tour.col.deliveryPoint') },
  { key: 'summary', label: t('dispatching.tour.col.summary') }
])
const requestColspan = computed(
  () =>
    1 + requestColumns.value.filter((column) => shown(column.key)).length + (props.disabled ? 0 : 1)
)
const shown = (key: string) => !hiddenColumns.value.includes(key)
const toggleColumn = (key: string) =>
  (hiddenColumns.value = shown(key)
    ? [...hiddenColumns.value, key]
    : hiddenColumns.value.filter((item) => item !== key))
const has = (value: string | null | undefined, needle: string) =>
  !needle.trim() || (value ?? '').toLowerCase().includes(needle.trim().toLowerCase())
const visibleRequests = computed(() =>
  listed.value.filter(
    (request) =>
      (!requestSearch.value.trim() ||
        [request.no, request.recipientName, request.deliveryPointName, request.summary].some(
          (value) => has(value, requestSearch.value)
        )) &&
      has(request.recipientName, filterRecipient.value) &&
      has(request.deliveryPointName, filterPoint.value) &&
      has(request.summary, filterProduct.value)
  )
)
const visibleTotal = computed(() =>
  visibleRequests.value.reduce((sum, request) => sum + (request.quantityL ?? 0), 0)
)
watch([requestSearch, filterRecipient, filterPoint, filterProduct], () => (requestPage.value = 1))
function exportRequests() {
  const head = [
    t('dispatching.tour.col.requestNo'),
    t('dispatching.tour.col.desiredDate'),
    t('dispatching.tour.col.recipient'),
    t('dispatching.tour.col.deliveryPoint'),
    t('dispatching.tour.col.summary')
  ]
  const rows = visibleRequests.value.map((request) => [
    request.no,
    request.desiredDate ?? '',
    request.recipientName,
    request.deliveryPointName,
    request.summary
  ])
  const csv = [head, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(';'))
    .join('\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
  link.download = `${props.initialData.no ?? 'tournee'}-commandes.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}
const minusButton =
  'cursor-pointer inline-flex items-center justify-center rounded p-1.5 text-destructive hover:bg-destructive/10'
/* The list of orders is paged at the bottom, as every list of the application. */
const requestPage = ref(1)
const requestLimit = ref(5)
const requestPages = computed(() =>
  Math.max(1, Math.ceil(visibleRequests.value.length / requestLimit.value))
)
const pagedRequests = computed(() => {
  const page = Math.min(requestPage.value, requestPages.value)
  return visibleRequests.value.slice((page - 1) * requestLimit.value, page * requestLimit.value)
})
function setRequestLimit(limit: number) {
  requestLimit.value = limit
  requestPage.value = 1
}
const removeRequest = (no: string) => {
  draft.requestNos = draft.requestNos.filter((x) => x !== no)
  draft.pumpRequestNos = (draft.pumpRequestNos ?? []).filter((x) => x !== no)
}
/* « Pompe »: the order must be delivered with a truck that has a pump (GU Logistique Livraison). */
const pumpOf = (no: string) => (draft.pumpRequestNos ?? []).includes(no)
const setPump = (no: string, ticked: boolean) => {
  const others = (draft.pumpRequestNos ?? []).filter((x) => x !== no)
  draft.pumpRequestNos = ticked ? [...others, no] : others
}

/* ---- Camions: the vehicles of the tour, filled by selection ---- */
const tractors = computed(() => (options.value?.vehicles ?? []).filter((v) => v.motorized))
const trailers = computed(() => (options.value?.vehicles ?? []).filter((v) => v.tanker))
const plateOf = (no: string | null | undefined) =>
  options.value?.vehicles.find((item) => item.no === no)?.plate ?? no ?? ''
const driverOf = (no: string | null | undefined) =>
  options.value?.drivers.find((item) => item.no === no)?.name ?? ''
const routeOf = (no: string | null | undefined) =>
  options.value?.routes.find((item) => item.no === no)?.name ?? ''
const vehicleRows = computed(() =>
  draft.vehicles.map((vehicle, index) => ({
    index,
    vehicle: plateOf(vehicle.vehicleNo),
    trailer: vehicle.trailerNo ? plateOf(vehicle.trailerNo) : '',
    driver: driverOf(vehicle.driverNo),
    route: routeOf(vehicle.routeTemplateNo),
    departureTime: vehicle.departureTime ?? ''
  }))
)
const vehicleColumns = computed<SubListColumn[]>(() => [
  { sortKey: 'vehicle', label: t('dispatching.tour.vehicle') },
  { sortKey: 'driver', label: t('dispatching.tour.driver'), filter: true },
  { sortKey: 'trailer', label: t('dispatching.tour.trailer') },
  { sortKey: 'route', label: t('dispatching.tour.route') },
  { sortKey: 'departureTime', label: t('dispatching.tour.departureTime') }
])
/* Search, filter, columns, export and information of the list of trucks. */
const vehicleSearch = ref('')
const showVehicleFilter = ref(false)
const filterDriver = ref('')
const filterRoute = ref('')
const hiddenVehicleColumns = ref<string[]>([])
const vehicleOptionalColumns = computed(() =>
  vehicleColumns.value
    .filter((column) => column.sortKey !== 'vehicle')
    .map((column) => ({
      key: column.sortKey,
      label: column.label
    }))
)
const shownVehicleColumns = computed(() =>
  vehicleColumns.value.filter((column) => !hiddenVehicleColumns.value.includes(column.sortKey))
)
const toggleVehicleColumn = (key: string) =>
  (hiddenVehicleColumns.value = hiddenVehicleColumns.value.includes(key)
    ? hiddenVehicleColumns.value.filter((item) => item !== key)
    : [...hiddenVehicleColumns.value, key])
const visibleVehicles = computed(() =>
  vehicleRows.value.filter(
    (row) =>
      (!vehicleSearch.value.trim() ||
        [row.vehicle, row.trailer, row.driver, row.route, row.departureTime].some((value) =>
          has(value, vehicleSearch.value)
        )) &&
      has(row.driver, filterDriver.value) &&
      has(row.route, filterRoute.value)
  )
)
const capacityShown = computed(() =>
  visibleVehicles.value.reduce(
    (sum, row) =>
      sum + (options.value?.vehicles.find((item) => item.plate === row.vehicle)?.capacityL ?? 0),
    0
  )
)
function exportVehicles() {
  const head = vehicleColumns.value.map((column) => column.label)
  const rows = visibleVehicles.value.map((row) => [
    row.vehicle,
    row.driver,
    row.trailer,
    row.route,
    row.departureTime
  ])
  const csv = [head, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(';'))
    .join('\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
  link.download = `${props.initialData.no ?? 'tournee'}-camions.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}
const vehicleDialog = ref(false)
const editIndex = ref<number | null>(null)
const vehicleDraft = ref<TourVehicleInput>(
  copyVehicle({ vehicleNo: '', trailerNo: null, driverNo: null })
)
function openVehicle(index: number | null) {
  editIndex.value = index
  vehicleDraft.value = copyVehicle(
    index === null
      ? { vehicleNo: '', trailerNo: null, driverNo: null }
      : (draft.vehicles[index] as TourVehicleInput)
  )
  vehicleDialog.value = true
}
/* Choosing a truck brings its driver, and its trailer when that one is a tanker. */
function chooseTractor(no: string) {
  vehicleDraft.value.vehicleNo = no
  const chosen = options.value?.vehicles.find((item) => item.no === no)
  if (!chosen) return
  const coupled = options.value?.vehicles.find((item) => item.no === chosen.coupledTrailerNo)
  vehicleDraft.value.trailerNo = coupled?.tanker ? coupled.no : null
  vehicleDraft.value.driverNo = chosen.assignedDriverNo
}
/* Meetings: choosing a truck only offers those whose capacity covers the litres of the chosen
 * orders that the other trucks of the tour do not carry yet. */
const orderedL = computed(() =>
  draft.requestNos.reduce(
    (sum, no) => sum + (knownRequests.value.find((request) => request.no === no)?.quantityL ?? 0),
    0
  )
)
const remainingL = computed(() => {
  const carried = draft.vehicles
    .filter((_, index) => index !== editIndex.value)
    .reduce(
      (sum, vehicle) =>
        sum +
        (options.value?.vehicles.find((item) => item.no === vehicle.vehicleNo)?.capacityL ?? 0),
      0
    )
  return Math.max(0, orderedL.value - carried)
})
/* Meetings: the trucks whose capacity is closest to the litres still to load come first, those
 * that cover them (closest first), then those slightly smaller (closest first). Every truck stays
 * offered, since a partial delivery is possible; a tractor without tanker, whose load depends on
 * the trailer chosen next, comes last. */
const byClosestCapacity = (list: TourOptionsApi['vehicles']) => {
  const need = remainingL.value
  const sized = list.filter((item) => item.capacityL > 0)
  const covering = sized
    .filter((item) => item.capacityL >= need)
    .sort((a, b) => a.capacityL - b.capacityL)
  const smaller = sized
    .filter((item) => item.capacityL < need)
    .sort((a, b) => b.capacityL - a.capacityL)
  const unknown = list.filter((item) => item.capacityL <= 0)
  return [...covering, ...smaller, ...unknown].map((item) => item.no)
}
const tractorOrder = computed(() => byClosestCapacity(tractors.value))
const trailerOrder = computed(() => byClosestCapacity(trailers.value))
/* The lists offer every vehicle; the ones that may not go out (immobilized, out of service) are hidden. */
const referenceStore = useReferenceStore()
const unusable = (key: string, usable: { no: string }[]) =>
  referenceStore
    .getItems(key)
    .map((item) => item.code)
    .filter((code) => !usable.some((item) => item.no === code))
const alreadyChosen = computed(() =>
  draft.vehicles.some(
    (vehicle, index) =>
      index !== editIndex.value && vehicle.vehicleNo === vehicleDraft.value.vehicleNo
  )
)
function saveVehicle() {
  const next = copyVehicle(vehicleDraft.value)
  draft.vehicles =
    editIndex.value === null
      ? [...draft.vehicles, next]
      : draft.vehicles.map((vehicle, index) => (index === editIndex.value ? next : vehicle))
  vehicleDialog.value = false
}
const removeVehicle = (index: number) =>
  (draft.vehicles = draft.vehicles.filter((_, position) => position !== index))

const totals = computed(() => props.initialData.totals)
const summaryRequests = computed(() => t('dispatching.tour.requestCount', draft.requestNos.length))
const summaryVehicles = computed(() => t('dispatching.tour.vehicleCount', draft.vehicles.length))

/* « Enregistrer » only needs the basic information: orders and trucks are optional. */
const isComplete = computed(() => !!draft.depotSiteNo && !!draft.loadingDate)
const currentUserCode = useUserStore().user?.code ?? ''

defineExpose({ ...expose, isComplete })
</script>

<template>
  <div class="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
    <!-- Meeting of 7 December: no « Vérification de la répartition » block; a red message states why. -->
    <TourIssues v-if="!isNew && initialData.checks" :checks="initialData.checks" class="mb-4" />
    <FormSection
      v-model:open="expandedSections.general"
      :title="t('dispatching.tour.form.general')"
      :summary="[draft.description]"
    >
      <div class="space-y-3 min-w-0">
        <BaseFormField
          field="depotSiteNo"
          :label="t('dispatching.tour.depot')"
          :required="isRequired('depotSiteNo')"
        >
          <ReferenceLookup
            v-model="draft.depotSiteNo"
            reference-key="depotSites"
            :modal-title="t('dispatching.tour.depot')"
            detail-path="/fleet/sites"
            :disabled="disabled"
            :invalid="hasValidationError('depotSiteNo')"
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.description')">
          <FormInput v-model="draft.description" :maxlength="120" :disabled="disabled" />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.validUntil')">
          <DateFormInput v-model="draft.validUntil" :disabled="disabled" />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.region')">
          <ReferenceLookup
            v-model="draft.region"
            reference-key="planningRegions"
            :modal-title="t('dispatching.tour.region')"
            :placeholder="t('dispatching.tour.allRegions')"
            :disabled="disabled"
          />
        </BaseFormField>
      </div>
      <div class="space-y-3 min-w-0">
        <BaseFormField
          field="loadingDate"
          :label="t('dispatching.tour.loadingDate')"
          :required="isRequired('loadingDate')"
        >
          <DateFormInput
            v-model="draft.loadingDate"
            :disabled="disabled"
            :invalid="hasValidationError('loadingDate')"
          />
        </BaseFormField>
        <!-- Filled by the application, never typed: shown greyed. -->
        <BaseFormField :label="t('dispatching.tour.userId')">
          <FormInput
            :model-value="initialData.createdBy ?? currentUserCode"
            class="bg-muted opacity-60"
            disabled
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.createdOn')">
          <FormInput
            :model-value="formatDate(initialData.createdAt ?? new Date().toISOString())"
            class="bg-muted opacity-60"
            disabled
          />
        </BaseFormField>
        <template v-if="totals">
          <BaseFormField :label="t('dispatching.tour.toDeliverL')">
            <FormInput
              :model-value="`${formatNumber(totals.quantityL)} L`"
              class="bg-muted opacity-60"
              disabled
            />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.tour.capacity')">
            <FormInput
              :model-value="`${formatNumber(totals.capacityL)} L`"
              class="bg-muted opacity-60"
              disabled
            />
          </BaseFormField>
        </template>
      </div>
    </FormSection>

    <FormSection
      v-model:open="expandedSections.requests"
      :title="t('dispatching.tour.requests')"
      :summary="[summaryRequests]"
    >
      <div class="xl:col-span-2 min-w-0 space-y-2" data-testid="tour-requests">
        <!-- Corner of the section, as in the reference design: a classic search input on the left;
             filter, columns, export, information and « Ajouter une commande » on the right. -->
        <TourListToolbar
          v-model:search="requestSearch"
          v-model:filter-open="showRequestFilter"
          :columns="requestColumns"
          :hidden="hiddenColumns"
          :info-lines="[
            t('dispatching.tour.infoCount', { count: visibleRequests.length }),
            t('dispatching.tour.infoTotal', { volume: formatNumber(visibleTotal) })
          ]"
          :can-export="!!visibleRequests.length"
          testid-prefix="tour-requests"
          @toggle-column="toggleColumn"
          @export="exportRequests"
        >
          <template #add>
            <button
              v-if="!disabled"
              type="button"
              class="ml-1 cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-border rounded hover:bg-accent"
              data-testid="tour-add-request"
              @click="adding = true"
            >
              <Plus class="w-4 h-4 text-primary" /> {{ t('dispatching.tour.addRequests') }}
            </button>
          </template>
        </TourListToolbar>
        <div v-if="showRequestFilter" class="grid gap-2 sm:grid-cols-3">
          <BaseFormField :label="t('dispatching.tour.col.recipient')">
            <FormInput v-model="filterRecipient" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.tour.col.deliveryPoint')">
            <FormInput v-model="filterPoint" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.tour.col.summary')">
            <FormInput v-model="filterProduct" />
          </BaseFormField>
        </div>
        <div class="overflow-x-auto rounded border border-border">
          <table class="w-full text-sm">
            <thead class="bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
              <tr>
                <th class="px-3 py-2">{{ t('dispatching.tour.col.requestNo') }}</th>
                <th v-if="shown('pump')" class="px-3 py-2">
                  {{ t('dispatching.tour.col.pump') }}
                </th>
                <th v-if="shown('desiredDate')" class="px-3 py-2">
                  {{ t('dispatching.tour.col.desiredDate') }}
                </th>
                <th v-if="shown('recipient')" class="px-3 py-2">
                  {{ t('dispatching.tour.col.recipient') }}
                </th>
                <th v-if="shown('deliveryPoint')" class="px-3 py-2">
                  {{ t('dispatching.tour.col.deliveryPoint') }}
                </th>
                <th v-if="shown('summary')" class="px-3 py-2">
                  {{ t('dispatching.tour.col.summary') }}
                </th>
                <th v-if="!disabled" class="w-10 px-3 py-2"></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              <tr v-if="!pagedRequests.length">
                <td :colspan="requestColspan" class="px-3 py-4 text-sm text-muted-foreground">
                  {{
                    listed.length ? t('common.subList.noMatch') : t('dispatching.tour.noRequests')
                  }}
                </td>
              </tr>
              <tr v-for="request in pagedRequests" :key="request.no">
                <td class="px-3 py-2 text-primary font-medium">{{ request.no }}</td>
                <td v-if="shown('pump')" class="px-3 py-2">
                  <ToggleSwitch
                    :model-value="pumpOf(request.no)"
                    :disabled="disabled"
                    :aria-label="t('dispatching.tour.col.pump')"
                    :data-testid="`pump-${request.no}`"
                    @update:model-value="setPump(request.no, $event)"
                  />
                </td>
                <td v-if="shown('desiredDate')" class="px-3 py-2">
                  {{ request.desiredDate ? formatDate(request.desiredDate) : '-' }}
                </td>
                <td v-if="shown('recipient')" class="px-3 py-2">{{ request.recipientName }}</td>
                <td v-if="shown('deliveryPoint')" class="px-3 py-2">
                  {{ request.deliveryPointName }}
                </td>
                <td v-if="shown('summary')" class="px-3 py-2">{{ request.summary }}</td>
                <td v-if="!disabled" class="px-3 py-2 text-right">
                  <button
                    type="button"
                    :class="minusButton"
                    :title="t('dispatching.tour.removeRequest')"
                    :aria-label="t('dispatching.tour.removeRequest')"
                    :data-testid="`remove-request-${request.no}`"
                    @click="removeRequest(request.no)"
                  >
                    <Trash2 class="h-4 w-4" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <PaginationBar
          v-if="listed.length"
          :page="requestPage"
          :total-pages="requestPages"
          :total="visibleRequests.length"
          :limit="requestLimit"
          :page-size-options="[5, 10, 20]"
          @update:page="requestPage = $event"
          @update:limit="setRequestLimit"
        />
      </div>
    </FormSection>

    <FormSection
      v-model:open="expandedSections.vehicles"
      :title="t('dispatching.tour.vehicles')"
      :summary="[summaryVehicles]"
    >
      <div class="xl:col-span-2 min-w-0 space-y-2" data-field="vehicles">
        <TourListToolbar
          v-model:search="vehicleSearch"
          v-model:filter-open="showVehicleFilter"
          :columns="vehicleOptionalColumns"
          :hidden="hiddenVehicleColumns"
          :info-lines="[
            t('dispatching.tour.infoVehicles', { count: visibleVehicles.length }),
            t('dispatching.tour.infoCapacity', { volume: formatNumber(capacityShown) })
          ]"
          :can-export="!!visibleVehicles.length"
          testid-prefix="tour-vehicles"
          @toggle-column="toggleVehicleColumn"
          @export="exportVehicles"
        >
          <template #add>
            <button
              v-if="!disabled"
              type="button"
              class="ml-1 cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm border border-border rounded hover:bg-accent"
              data-testid="tour-add-vehicle"
              @click="openVehicle(null)"
            >
              <Plus class="w-4 h-4 text-primary" /> {{ t('dispatching.tour.addVehicle') }}
            </button>
          </template>
        </TourListToolbar>
        <div v-if="showVehicleFilter" class="grid gap-2 sm:grid-cols-2">
          <BaseFormField :label="t('dispatching.tour.driver')">
            <FormInput v-model="filterDriver" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.tour.route')">
            <FormInput v-model="filterRoute" />
          </BaseFormField>
        </div>
        <RecordSubList
          :rows="visibleVehicles"
          :columns="shownVehicleColumns"
          :filter-from="100000"
          row-key="index"
          :empty-text="t('dispatching.tour.noVehicle')"
        >
          <!-- The pencil, then the bin on the last column, behind on the right. -->
          <template v-if="!disabled" #actions="{ row }">
            <button
              type="button"
              class="cursor-pointer p-1.5 text-muted-foreground hover:text-primary"
              :aria-label="t('common.edit')"
              @click="openVehicle(Number(row.index))"
            >
              <PenLine class="w-4 h-4" />
            </button>
            <button
              type="button"
              :class="minusButton"
              :title="t('common.delete')"
              :aria-label="t('common.delete')"
              @click="removeVehicle(Number(row.index))"
            >
              <Trash2 class="h-4 w-4" />
            </button>
          </template>
        </RecordSubList>
      </div>
    </FormSection>

    <AuditFormSection v-if="!isNew" v-model:open="expandedSections.audit" :record="initialData" />

    <TourAddRequestsDialog
      :open="adding"
      :requests="addable"
      @confirm="addRequests"
      @cancel="adding = false"
    />

    <ConfirmDialog
      :open="vehicleDialog"
      :title="
        editIndex === null ? t('dispatching.tour.addVehicle') : t('dispatching.tour.editVehicle')
      "
      :confirm-label="t('common.confirm')"
      :confirm-disabled="!vehicleDraft.vehicleNo || alreadyChosen"
      :confirm-disabled-hint="
        alreadyChosen ? t('dispatching.tour.vehicleTwice') : t('dispatching.tour.pickVehicleHint')
      "
      panel-class="max-w-lg"
      @confirm="saveVehicle"
      @cancel="vehicleDialog = false"
    >
      <div class="space-y-3">
        <BaseFormField :label="t('dispatching.tour.vehicle')" required>
          <ReferenceLookup
            :model-value="vehicleDraft.vehicleNo"
            reference-key="motorizedVehicles"
            :modal-title="t('dispatching.tour.vehicle')"
            detail-path="/fleet/vehicles"
            :exclude-codes="unusable('motorizedVehicles', tractors)"
            :order-codes="tractorOrder"
            @update:model-value="chooseTractor"
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.driver')">
          <ReferenceLookup
            :model-value="vehicleDraft.driverNo ?? null"
            reference-key="drivers"
            :modal-title="t('dispatching.tour.driver')"
            detail-path="/fleet/drivers"
            :placeholder="t('dispatching.tour.noDriver')"
            @update:model-value="vehicleDraft.driverNo = $event || null"
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.trailer')">
          <ReferenceLookup
            :model-value="vehicleDraft.trailerNo ?? null"
            reference-key="trailers"
            :modal-title="t('dispatching.tour.trailer')"
            detail-path="/fleet/vehicles"
            :placeholder="t('dispatching.tour.noTrailer')"
            :exclude-codes="unusable('trailers', trailers)"
            :order-codes="trailerOrder"
            @update:model-value="vehicleDraft.trailerNo = $event || null"
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.route')">
          <ReferenceLookup
            :model-value="vehicleDraft.routeTemplateNo ?? null"
            reference-key="routeTemplates"
            :modal-title="t('dispatching.tour.route')"
            detail-path="/fleet/route-templates"
            :placeholder="t('dispatching.tour.noRoute')"
            @update:model-value="vehicleDraft.routeTemplateNo = $event || null"
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.departureTime')">
          <FormInput
            type="time"
            :model-value="vehicleDraft.departureTime"
            @update:model-value="vehicleDraft.departureTime = String($event ?? '')"
          />
        </BaseFormField>
      </div>
    </ConfirmDialog>
  </div>
</template>
