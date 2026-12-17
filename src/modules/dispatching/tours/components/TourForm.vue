<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PenLine, Plus, Trash2 } from '@lucide/vue'
import type { SubListColumn } from '@/components/shared/RecordSubList.vue'
import { useEntityForm, type FormValidationError } from '@/composables/useEntityForm'
import { useFormValidationUi } from '@/composables/useFormValidationUi'
import { useReferenceStore } from '@/stores/referenceStore'
import { useUserStore } from '@/stores/user'
import ListTools from '@/components/shared/ListTools.vue'
import TourHistory from './TourHistory.vue'
import { fitOf, rankByFit } from '../domain/vehicleFit'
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
  history: false,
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
        ordererNo: line.ordererNo,
        recipientName: line.recipientName,
        deliveryPointNo: line.deliveryPointNo,
        deliveryPointName: line.deliveryPointName,
        region: line.region,
        desiredDate: line.desiredDate,
        quantityL: line.quantity,
        status: 'pending',
        summary: `${line.productName} ${formatNumber(line.quantity)} ${line.unit}`,
        lines: []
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
/* Filter, columns, export and information of the list of orders; the search is the one of the list. */
const showRequestFilter = ref(false)
const filterRecipient = ref('')
const filterPoint = ref('')
const hiddenColumns = ref<string[]>([])
const requestColumns = computed(() => [
  { key: 'ordererNo', label: t('dispatching.tour.col.ordererNo') },
  { key: 'recipient', label: t('dispatching.tour.col.customerName') },
  { key: 'deliveryPoint', label: t('dispatching.tour.col.recipientCode') },
  { key: 'desiredDate', label: t('dispatching.tour.col.desiredDate') },
  { key: 'region', label: t('dispatching.tour.col.managementCentre') },
  { key: 'pump', label: t('dispatching.tour.col.pump') }
])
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
      has(request.recipientName, filterRecipient.value) &&
      has(request.deliveryPointNo, filterPoint.value)
  )
)
const visibleTotal = computed(() =>
  visibleRequests.value.reduce((sum, request) => sum + (request.quantityL ?? 0), 0)
)
function exportRequests() {
  const head = [
    t('dispatching.tour.col.requestNo'),
    t('dispatching.tour.col.ordererNo'),
    t('dispatching.tour.col.customerName'),
    t('dispatching.tour.col.recipientCode'),
    t('dispatching.tour.col.desiredDate'),
    t('dispatching.tour.col.managementCentre'),
    t('dispatching.tour.col.pump')
  ]
  const rows = visibleRequests.value.map((request) => [
    request.no,
    request.ordererNo,
    request.recipientName,
    request.deliveryPointNo,
    request.desiredDate ?? '',
    request.region,
    pumpOf(request.no) ? t('common.yes') : t('common.no')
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
/* The orders of the list: same component as the trucks and the order lines. */
const requestListColumns = computed<SubListColumn[]>(() => [
  { sortKey: 'no', label: t('dispatching.tour.col.requestNo') },
  ...(shown('ordererNo')
    ? [{ sortKey: 'ordererNo', label: t('dispatching.tour.col.ordererNo') }]
    : []),
  ...(shown('recipient')
    ? [
        {
          sortKey: 'recipient',
          field: 'recipientName',
          label: t('dispatching.tour.col.customerName')
        }
      ]
    : []),
  ...(shown('deliveryPoint')
    ? [
        {
          sortKey: 'deliveryPoint',
          field: 'deliveryPointNo',
          label: t('dispatching.tour.col.recipientCode')
        }
      ]
    : []),
  ...(shown('desiredDate')
    ? [
        {
          sortKey: 'desiredDate',
          label: t('dispatching.tour.col.desiredDate'),
          formatter: (value: unknown) => (value ? formatDate(String(value)) : '-')
        }
      ]
    : []),
  ...(shown('region')
    ? [{ sortKey: 'region', label: t('dispatching.tour.col.managementCentre') }]
    : []),
  ...(shown('pump')
    ? [{ sortKey: 'pump', label: t('dispatching.tour.col.pump'), formatter: () => '' }]
    : [])
])
const requestRows = computed(() =>
  visibleRequests.value.map((request) => ({ ...request, pump: pumpOf(request.no) }))
)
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
/* Filter, columns, export and information of the list of trucks. */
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
    (row) => has(row.driver, filterDriver.value) && has(row.route, filterRoute.value)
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
  // What another line of this tour already holds is not brought along.
  vehicleDraft.value.trailerNo =
    coupled?.tanker && !takenVehicles.value.includes(coupled.no) ? coupled.no : null
  vehicleDraft.value.driverNo =
    chosen.assignedDriverNo && !takenDrivers.value.includes(chosen.assignedDriverNo)
      ? chosen.assignedDriverNo
      : null
}
/* Meeting of 14 December: the orders come before the trucks so that the trucks are offered by fit.
 * The ones whose compartments, in litres, match what is ordered come first, so that the fewest
 * compartments leave empty. What the other trucks of the tour already carry is taken off. */
const orderedLines = computed(() =>
  draft.requestNos.flatMap(
    (no) => knownRequests.value.find((request) => request.no === no)?.lines ?? []
  )
)
const optionVehicle = (no: string | null | undefined) =>
  options.value?.vehicles.find((item) => item.no === no)
/* The compartments a line of the tour loads: the ones of its trailer, else of its tractor. */
const compartmentsOfLine = (line: TourVehicleInput) =>
  optionVehicle(line.trailerNo)?.compartments ?? optionVehicle(line.vehicleNo)?.compartments ?? []
const linesLeft = computed(() =>
  draft.vehicles
    .filter((_, index) => index !== editIndex.value)
    .reduce(
      (left, vehicle) => fitOf(compartmentsOfLine(vehicle), left).residual,
      orderedLines.value
    )
)
const tractorOrder = computed(() =>
  rankByFit(
    tractors.value.map((item) => ({ no: item.no, compartments: item.compartments })),
    linesLeft.value
  )
)
const trailerOrder = computed(() =>
  rankByFit(
    trailers.value.map((item) => ({ no: item.no, compartments: item.compartments })),
    linesLeft.value
  )
)
/* What the combination being chosen leaves empty and still to deliver, shown under the choice. */
const chosenFit = computed(() => {
  if (!orderedLines.value.length || !vehicleDraft.value.vehicleNo) return null
  // A tractor alone has no compartments: nothing to say until its tanker is chosen.
  const compartments = compartmentsOfLine(vehicleDraft.value)
  return compartments.length ? fitOf(compartments, linesLeft.value) : null
})
/* The lists offer every vehicle; the ones that may not go out (immobilized, out of service) are hidden. */
const referenceStore = useReferenceStore()
const unusable = (key: string, usable: { no: string }[]) =>
  referenceStore
    .getItems(key)
    .map((item) => item.code)
    .filter((code) => !usable.some((item) => item.no === code))
/* A truck, a trailer or a driver already taken by another line of this tour leaves the lists. */
const otherLines = computed(() => draft.vehicles.filter((_, index) => index !== editIndex.value))
const takenVehicles = computed(() =>
  otherLines.value.flatMap((line) => [line.vehicleNo, line.trailerNo ?? ''].filter(Boolean))
)
const takenDrivers = computed(() =>
  otherLines.value.flatMap((line) => (line.driverNo ? [line.driverNo] : []))
)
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
        <!-- Filled by the application, never typed: shown greyed. -->
        <BaseFormField :label="t('dispatching.tour.idTour')">
          <FormInput :model-value="initialData.no ?? ''" class="bg-muted opacity-60" disabled />
        </BaseFormField>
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
        <BaseFormField :label="t('dispatching.tour.description')">
          <FormInput v-model="draft.description" :maxlength="120" :disabled="disabled" />
        </BaseFormField>
      </div>
      <div class="space-y-3 min-w-0">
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
        <BaseFormField :label="t('dispatching.tour.validUntil')">
          <DateFormInput v-model="draft.validUntil" :disabled="disabled" />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.statusField')">
          <FormInput
            :model-value="t(`dispatching.tour.status.${initialData.status ?? 'entry'}`)"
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
        <div v-if="showRequestFilter" class="grid gap-2 sm:grid-cols-2">
          <BaseFormField :label="t('dispatching.tour.col.customerName')">
            <FormInput v-model="filterRecipient" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.tour.col.recipientCode')">
            <FormInput v-model="filterPoint" />
          </BaseFormField>
        </div>
        <!-- One list component for the orders, the trucks and the order lines: search with its
             magnifier and pages from three elements; the tools and « Ajouter » on the right. -->
        <RecordSubList
          :rows="requestRows"
          :columns="requestListColumns"
          :known-count="listed.length"
          row-key="no"
          :empty-text="t('dispatching.tour.noRequests')"
        >
          <template #toolbar>
            <ListTools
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
            </ListTools>
          </template>
          <template #cell-no="{ text }">
            <span class="text-primary font-medium">{{ text }}</span>
          </template>
          <template #cell-pump="{ row }">
            <ToggleSwitch
              :model-value="pumpOf(String(row.no))"
              :disabled="disabled"
              :aria-label="t('dispatching.tour.col.pump')"
              :data-testid="`pump-${row.no}`"
              @update:model-value="setPump(String(row.no), $event)"
            />
          </template>
          <!-- The bin on the first column. -->
          <template v-if="!disabled" #leading="{ row }">
            <button
              type="button"
              :class="minusButton"
              :title="t('dispatching.tour.removeRequest')"
              :aria-label="t('dispatching.tour.removeRequest')"
              :data-testid="`remove-request-${row.no}`"
              @click="removeRequest(String(row.no))"
            >
              <Trash2 class="h-4 w-4" />
            </button>
          </template>
        </RecordSubList>
      </div>
    </FormSection>

    <FormSection
      v-model:open="expandedSections.vehicles"
      :title="t('dispatching.tour.vehicles')"
      :summary="[summaryVehicles]"
    >
      <div class="xl:col-span-2 min-w-0 space-y-2" data-field="vehicles">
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
          :known-count="vehicleRows.length"
          row-key="index"
          :empty-text="t('dispatching.tour.noVehicle')"
        >
          <template #toolbar>
            <ListTools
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
            </ListTools>
          </template>
          <!-- The pencil, then the bin, on the first column. -->
          <template v-if="!disabled" #leading="{ row }">
            <button
              type="button"
              class="cursor-pointer p-1.5 text-muted-foreground hover:text-primary"
              :aria-label="t('common.edit')"
              :title="t('common.edit')"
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

    <FormSection
      v-if="!isNew"
      v-model:open="expandedSections.history"
      :title="t('dispatching.tour.form.history')"
      :summary="[]"
    >
      <div class="xl:col-span-2 min-w-0">
        <TourHistory :events="initialData.events ?? []" />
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
            :exclude-codes="[...unusable('motorizedVehicles', tractors), ...takenVehicles]"
            :order-codes="tractorOrder"
            @update:model-value="chooseTractor"
          />
          <p v-if="chosenFit" class="mt-1 text-xs text-muted-foreground" data-testid="vehicle-fit">
            {{
              t('dispatching.tour.fitHint', {
                empty: formatNumber(chosenFit.emptyL),
                left: formatNumber(chosenFit.unplacedL)
              })
            }}
          </p>
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.driver')">
          <ReferenceLookup
            :model-value="vehicleDraft.driverNo ?? null"
            reference-key="drivers"
            :modal-title="t('dispatching.tour.driver')"
            detail-path="/fleet/drivers"
            :placeholder="t('dispatching.tour.noDriver')"
            :exclude-codes="[...unusable('drivers', options?.drivers ?? []), ...takenDrivers]"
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
            :exclude-codes="[...unusable('trailers', trailers), ...takenVehicles]"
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
