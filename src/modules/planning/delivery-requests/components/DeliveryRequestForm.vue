<script lang="ts" setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { FUEL_DELIVERY_MODES, type FuelDeliveryMode } from '@/modules/dispatching/shared/fuelScope'
import { useI18n } from 'vue-i18n'
import { PenLine, Plus, Trash2 } from '@lucide/vue'
import { useEntityForm, type FormValidationError } from '@/composables/useEntityForm'
import { useFormValidationUi } from '@/composables/useFormValidationUi'
import { deliveryPointService } from '@/modules/planning/delivery-points'
import { customerService } from '@/modules/planning/customers'
import type { SubListColumn } from '@/components/shared/RecordSubList.vue'
import { formatNumber } from '@/utils/format'
import ListTools from '@/components/shared/ListTools.vue'
import { useReferenceStore } from '@/stores/referenceStore'
import { useUserStore } from '@/stores/user'
import { productService } from '@/modules/planning/products'
import { usePlanningCircuit } from '@/modules/planning/planning-settings'
import type {
  DeliveryRequestApi,
  DeliveryRequestKind,
  DeliveryRequestLine,
  DeliveryRequestLineApi,
  DeliverySlot,
  FreightPayer,
  NotificationChannel
} from '../types/deliveryRequest.types'

const props = withDefaults(
  defineProps<{
    initialData?: Partial<DeliveryRequestApi>
    disabled?: boolean
    isNew?: boolean
    validationErrors?: string[]
  }>(),
  {
    initialData: () => ({}),
    disabled: false,
    isNew: false,
    validationErrors: () => []
  }
)

const { t } = useI18n()
/* Fuel orders are entered from Dispatching, the classic articles from Transport. */
const isFuelForm = useRoute().path.startsWith('/dispatching')
const productKey = isFuelForm ? 'fuelProducts' : 'classicProducts'
/* « Quantité à enlever »: only a fuel order picked up by the client or fed by pipeline has it. */
const withPickup = computed(
  () => isFuelForm && (draft.deliveryMode === 'pickup' || draft.deliveryMode === 'pipeline')
)
/* The form follows the company's circuit (TRS07-US05): reference label, counting unit, channels. */
const { circuit } = usePlanningCircuit()
const hiddenChannels = computed(() =>
  ['sms', 'call', 'email', 'whatsapp'].filter(
    (channel) => !(circuit.value.channels as string[]).includes(channel)
  )
)
/** An orderer orders for his own record: the field is filled for him and stays locked. */
const ownOrderer = useUserStore().user?.ordererNo ?? ''

const emptyLine = (lineNo: number): DeliveryRequestLine => ({
  lineNo,
  productNo: '',
  quantity: 0,
  weightKg: null,
  volumeM3: null
})

/* Each line is copied so that editing it never touches the record the changes are compared with. */
const { draft, isRequired, expose } = useEntityForm({
  initialData: () => ({
    ...props.initialData,
    ...(props.initialData.lines
      ? {
          lines: props.initialData.lines.map(
            ({ lineNo, productNo, quantity, weightKg, volumeM3, pickupQuantity }) => ({
              lineNo,
              productNo,
              quantity,
              weightKg,
              volumeM3,
              pickupQuantity: pickupQuantity ?? null
            })
          )
        }
      : {})
  }),
  empty: () => ({
    kind: 'sale' as DeliveryRequestKind,
    pickupPointNo: null as string | null,
    content: '',
    unitCount: null as number | null,
    requiredEquipmentTypeNo: null as string | null,
    ordererNo: ownOrderer,
    deliveryPointNo: '',
    desiredDate: '',
    validUntil: null as string | null,
    externalReference: '',
    freightPayer: 'orderer' as FreightPayer,
    deliveryMode: 'tour' as FuelDeliveryMode,
    comment: '',
    /* A fuel order starts with no line: « Ajouter une ligne » opens the window that fills it. */
    lines: (isFuelForm ? [] : [emptyLine(1)]) as DeliveryRequestLine[],
    notificationChannel: 'sms' as NotificationChannel,
    confirmationRequired: true,
    preferredSlot: 'any' as DeliverySlot,
    fullDeliveryRequired: false,
    recipientPhone: '',
    recipientEmail: ''
  }),
  required: ['ordererNo', 'deliveryPointNo', 'desiredDate', 'freightPayer', 'lines'],
  labelOf: (field) =>
    field === 'lines'
      ? t('planning.deliveryRequests.lines.title')
      : t(`planning.deliveryRequests.form.${field}`),
  validate: (values) => {
    const errors: FormValidationError[] = []
    // The weight is always asked for goods: it decides the vehicle (TRS01-US02). Fuel is counted
    // in litres and asks for none.
    if (
      values.lines.some(
        (line) =>
          !line.productNo ||
          !(Number(line.quantity) > 0) ||
          (!isFuelForm && !(Number(line.weightKg) > 0))
      )
    ) {
      errors.push({
        fieldKey: 'lines',
        label: t(
          isFuelForm
            ? 'planning.deliveryRequests.lines.incompleteFuel'
            : 'planning.deliveryRequests.lines.incomplete'
        )
      })
    }
    if (circuit.value.externalReferenceRequired && !String(values.externalReference ?? '').trim()) {
      errors.push({ fieldKey: 'externalReference', label: circuit.value.externalReferenceLabel })
    }
    if (values.kind !== 'sale' && !values.pickupPointNo) {
      errors.push({
        fieldKey: 'pickupPointNo',
        label: t('planning.deliveryRequests.form.pickupPointNo')
      })
    }
    return errors
  }
})

const expandedSections = ref({ general: true, goods: true, preferences: true, audit: false })
const { hasValidationError } = useFormValidationUi({
  validationErrors: () => props.validationErrors,
  expandedSections,
  fieldSections: {
    ordererNo: 'general',
    deliveryPointNo: 'general',
    pickupPointNo: 'general',
    externalReference: 'general',
    desiredDate: 'general',
    freightPayer: 'general',
    lines: 'goods'
  },
  fieldValues: () => ({ ...draft })
})

async function addLine() {
  const next = draft.lines.reduce((max, line) => Math.max(max, line.lineNo), 0) + 1
  draft.lines = [...draft.lines, emptyLine(next)]
  await nextTick()
  linesList.value?.showLastPage()
}
function removeLine(lineNo: number) {
  draft.lines = draft.lines.filter((line) => line.lineNo !== lineNo)
}

const lineRows = computed(() => (props.initialData.lines ?? []) as DeliveryRequestLineApi[])
const asLine = (row: unknown) => row as DeliveryRequestLine

/* ---- Transport: the lines are typed in the table itself. Typing in a cell must never move the
 * row, so no sorting. ---- */
const lineItems = computed(() => draft.lines as unknown as Record<string, unknown>[])
const lineColumns = computed<SubListColumn[]>(() => [
  { sortKey: 'no', field: 'lineNo', label: '#' },
  {
    sortKey: 'productNo',
    label: `${t('planning.deliveryRequests.form.productNo')} *`
  },
  { sortKey: 'quantity', label: `${t('planning.deliveryRequests.form.quantity')} *` },
  { sortKey: 'weightKg', label: `${t('planning.deliveryRequests.form.weightKg')} *` },
  { sortKey: 'volumeM3', label: t('planning.deliveryRequests.form.volumeM3') }
])

/* ---- Dispatching (fuel): a read-only table like the sales orders and the trucks of a tour. The
 * bin is on the first column; « Ajouter une ligne » and the pencil open a window holding the
 * fields of the line. ---- */
const referenceStore = useReferenceStore()
const unitByProduct = new Map<string, string>()
const unitOf = (productNo: string) =>
  unitByProduct.get(productNo) ??
  lineRows.value.find((line) => line.productNo === productNo)?.unit ??
  ''
const fuelItems = computed(
  () =>
    (props.disabled
      ? lineRows.value
      : draft.lines.map((line) => ({
          ...line,
          productName: referenceStore.getLabel(productKey, line.productNo),
          unit: unitOf(line.productNo)
        }))) as unknown as Record<string, unknown>[]
)
const number = (value: unknown) =>
  value == null || value === '' ? '-' : formatNumber(Number(value))
const fuelColumns = computed<SubListColumn[]>(() => [
  {
    sortKey: 'productNo',
    field: 'productName',
    label: t('planning.deliveryRequests.form.productNo')
  },
  {
    sortKey: 'quantity',
    label: t('planning.deliveryRequests.form.quantity'),
    align: 'right',
    formatter: (value, row) =>
      `${formatNumber(Number(value))} ${(row as { unit?: string }).unit ?? ''}`.trim()
  },
  {
    sortKey: 'weightKg',
    label: t('planning.deliveryRequests.form.weightKg'),
    align: 'right',
    formatter: number
  },
  {
    sortKey: 'volumeM3',
    label: t('planning.deliveryRequests.form.volumeM3'),
    align: 'right',
    formatter: number
  },
  ...(withPickup.value
    ? [
        {
          sortKey: 'pickupQuantity',
          label: t('planning.deliveryRequests.form.pickupQuantity'),
          align: 'right' as const,
          formatter: (value: unknown, row: unknown) =>
            number(value ?? (row as { quantity?: number }).quantity)
        }
      ]
    : [])
])
/* Filter, columns, export and information of the list, as for the orders of a tour. */
const showLineFilter = ref(false)
const filterLineProduct = ref('')
const hiddenLineColumns = ref<string[]>([])
const lineToggleable = computed(() =>
  fuelColumns.value
    .filter((column) => !['productNo', 'quantity'].includes(column.sortKey))
    .map((column) => ({ key: column.sortKey, label: column.label }))
)
const toggleLineColumn = (key: string) =>
  (hiddenLineColumns.value = hiddenLineColumns.value.includes(key)
    ? hiddenLineColumns.value.filter((item) => item !== key)
    : [...hiddenLineColumns.value, key])
const visibleFuelItems = computed(() =>
  fuelItems.value.filter(
    (row) =>
      !filterLineProduct.value.trim() ||
      String(row.productName ?? '')
        .toLowerCase()
        .includes(filterLineProduct.value.trim().toLowerCase())
  )
)
const shownFuelColumns = computed(() =>
  fuelColumns.value.filter((column) => !hiddenLineColumns.value.includes(column.sortKey))
)
const visibleQuantity = computed(() =>
  visibleFuelItems.value.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0)
)
function exportLines() {
  const head = fuelColumns.value.map((column) => column.label)
  const rows = visibleFuelItems.value.map((row) => [
    row.productName,
    row.quantity,
    row.weightKg ?? '',
    row.volumeM3 ?? '',
    ...(withPickup.value ? [row.pickupQuantity ?? row.quantity] : [])
  ])
  const csv = [head, ...rows]
    .map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(';'))
    .join('\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
  link.download = `${props.initialData.no ?? 'commande'}-lignes.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}
const lineDialog = ref(false)
const lineEditNo = ref<number | null>(null)
const lineDraft = ref<DeliveryRequestLine>(emptyLine(1))
function openLine(lineNo: number | null) {
  lineEditNo.value = lineNo
  const known = draft.lines.find((line) => line.lineNo === lineNo)
  lineDraft.value = known
    ? { ...known }
    : emptyLine(draft.lines.reduce((max, line) => Math.max(max, line.lineNo), 0) + 1)
  lineDialog.value = true
}
const lineValid = computed(
  () => !!lineDraft.value.productNo && Number(lineDraft.value.quantity) > 0
)
async function saveLine() {
  const line = { ...lineDraft.value, quantity: Number(lineDraft.value.quantity) }
  draft.lines =
    lineEditNo.value === null
      ? [...draft.lines, line]
      : draft.lines.map((item) => (item.lineNo === lineEditNo.value ? line : item))
  lineDialog.value = false
  await nextTick()
  if (lineEditNo.value === null) linesList.value?.showLastPage()
}
watch(
  () => `${lineDraft.value.productNo}|${lineDraft.value.quantity}`,
  () => {
    if (lineDialog.value) void prefill(lineDraft.value)
  }
)
const linesList = ref<{ showLastPage: () => void } | null>(null)

const totalWeight = computed(() =>
  draft.lines.reduce((sum, line) => sum + (Number(line.weightKg) || 0), 0)
)

/* A product configured with its unit weight and volume fills those of the line (TRS01-US08);
 * a value typed by hand is kept. */
const unitMeasures = new Map<string, { weightKg: number | null; volumeM3: number | null }>()
async function prefill(line: DeliveryRequestLine) {
  if (!line.productNo || !(Number(line.quantity) > 0)) return
  let unit = unitMeasures.get(line.productNo)
  if (!unit) {
    try {
      const product = await productService.getById(line.productNo)
      unit = { weightKg: product.unitWeightKg, volumeM3: product.unitVolumeM3 }
      unitMeasures.set(line.productNo, unit)
      if (product.unit) unitByProduct.set(line.productNo, product.unit)
    } catch {
      return
    }
  }
  const round = (value: number) => Math.round(value * 1000) / 1000
  if (line.weightKg == null && unit.weightKg) line.weightKg = round(unit.weightKg * line.quantity)
  if (line.volumeM3 == null && unit.volumeM3) line.volumeM3 = round(unit.volumeM3 * line.quantity)
}
watch(
  () => draft.lines.map((line) => `${line.productNo}|${line.quantity}`),
  () => {
    if (!props.disabled) for (const line of draft.lines) void prefill(line)
  }
)

/** A return is picked up at the recipient's site; the others at a depot. */
const pickupReference = computed(() => (draft.kind === 'return' ? 'deliveryPoints' : 'depotPoints'))

/* On a new order, the recipient's preferences are copied from its record once the delivery point
 * is chosen; they stay editable for this order only. If the record cannot be read, the fields keep
 * their values and the server fills them from the recipient. */
watch(
  () => draft.deliveryPointNo,
  async (no, previous) => {
    if (!props.isNew || !no || no === previous) return
    try {
      const point = await deliveryPointService.getById(no)
      if (!point.customerNo || draft.deliveryPointNo !== no) return
      const recipient = await customerService.getById(point.customerNo)
      if (draft.deliveryPointNo !== no) return
      // A channel the company no longer offers falls back to no notification.
      draft.notificationChannel = (circuit.value.channels as string[]).includes(
        recipient.notificationChannel
      )
        ? recipient.notificationChannel
        : 'none'
      draft.confirmationRequired = recipient.confirmationRequired
      draft.preferredSlot = recipient.preferredSlot
    } catch {
      /* kept as typed */
    }
  }
)

defineExpose(expose)
</script>

<template>
  <div class="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
    <FormSection
      v-model:open="expandedSections.general"
      :title="t('planning.deliveryRequests.form.general')"
      :summary="[initialData.deliveryPointName]"
    >
      <div class="space-y-3 min-w-0">
        <BaseFormField :label="t('planning.deliveryRequests.form.kind')" required>
          <OptionsSelect
            :model-value="draft.kind"
            options-key="deliveryRequestKind"
            :disabled="disabled"
            @update:model-value="draft.kind = String($event) as DeliveryRequestKind"
          />
          <p class="text-xs text-muted-foreground mt-1">
            {{ t(`planning.deliveryRequests.form.kindHint.${draft.kind}`) }}
          </p>
        </BaseFormField>
        <BaseFormField
          field="ordererNo"
          :label="t('planning.deliveryRequests.form.ordererNo')"
          :required="isRequired('ordererNo')"
        >
          <ReferenceLookup
            v-model="draft.ordererNo"
            reference-key="ordererCustomers"
            :modal-title="t('planning.deliveryRequests.form.ordererNo')"
            detail-path="/planning/customers"
            :disabled="disabled || !!ownOrderer"
            :invalid="hasValidationError('ordererNo')"
          />
        </BaseFormField>
        <BaseFormField
          field="deliveryPointNo"
          :label="t('planning.deliveryRequests.form.deliveryPointNo')"
          :required="isRequired('deliveryPointNo')"
        >
          <ReferenceLookup
            v-model="draft.deliveryPointNo"
            reference-key="deliveryPoints"
            :modal-title="t('planning.deliveryRequests.form.deliveryPointNo')"
            detail-path="/planning/delivery-points"
            :disabled="disabled"
            :invalid="hasValidationError('deliveryPointNo')"
          />
        </BaseFormField>
        <BaseFormField
          field="pickupPointNo"
          :label="t('planning.deliveryRequests.form.pickupPointNo')"
          :required="draft.kind !== 'sale'"
        >
          <ReferenceLookup
            :key="pickupReference"
            v-model="draft.pickupPointNo"
            :reference-key="pickupReference"
            :modal-title="t('planning.deliveryRequests.form.pickupPointNo')"
            detail-path="/planning/delivery-points"
            :disabled="disabled"
            :invalid="hasValidationError('pickupPointNo')"
          />
        </BaseFormField>
        <BaseFormField
          field="desiredDate"
          :label="t('planning.deliveryRequests.form.desiredDate')"
          :required="isRequired('desiredDate')"
        >
          <DateFormInput
            v-model="draft.desiredDate"
            :disabled="disabled"
            :invalid="hasValidationError('desiredDate')"
          />
        </BaseFormField>
        <BaseFormField :label="t('planning.deliveryRequests.form.validUntil')">
          <DateFormInput v-model="draft.validUntil" :disabled="disabled" />
          <p class="text-xs text-muted-foreground mt-1">
            {{ t('planning.deliveryRequests.form.validUntilHint') }}
          </p>
        </BaseFormField>
      </div>
      <div class="space-y-3 min-w-0">
        <BaseFormField
          field="externalReference"
          :label="circuit.externalReferenceLabel"
          :required="circuit.externalReferenceRequired"
        >
          <FormInput
            v-model="draft.externalReference"
            :maxlength="40"
            :disabled="disabled"
            :invalid="hasValidationError('externalReference')"
          />
          <p class="text-xs text-muted-foreground mt-1">
            {{ t('planning.deliveryRequests.form.externalReferenceHint') }}
          </p>
        </BaseFormField>
        <BaseFormField
          field="freightPayer"
          :label="t('planning.deliveryRequests.form.freightPayer')"
          :required="isRequired('freightPayer')"
        >
          <OptionsSelect
            :model-value="draft.freightPayer"
            options-key="freightPayer"
            :disabled="disabled"
            :invalid="hasValidationError('freightPayer')"
            @update:model-value="draft.freightPayer = String($event) as FreightPayer"
          />
        </BaseFormField>
        <BaseFormField v-if="isFuelForm" :label="t('dispatching.order.deliveryMode')">
          <select
            v-model="draft.deliveryMode"
            class="w-full rounded border border-input bg-background px-2 py-1.5 text-sm"
            :disabled="disabled"
          >
            <option v-for="mode in FUEL_DELIVERY_MODES" :key="mode" :value="mode">
              {{ t(`dispatching.order.mode.${mode}`) }}
            </option>
          </select>
        </BaseFormField>
        <BaseFormField :label="t('planning.deliveryRequests.form.comment')">
          <FormTextarea v-model="draft.comment" :rows="3" :disabled="disabled" />
        </BaseFormField>
        <BaseFormField :label="t('planning.deliveryRequests.form.requiredEquipment')">
          <ReferenceLookup
            v-model="draft.requiredEquipmentTypeNo"
            reference-key="equipmentTypes"
            :modal-title="t('planning.deliveryRequests.form.requiredEquipment')"
            :disabled="disabled"
          />
          <p class="text-xs text-muted-foreground mt-1">
            {{ t('planning.deliveryRequests.form.requiredEquipmentHint') }}
          </p>
        </BaseFormField>
      </div>
    </FormSection>

    <FormSection
      v-model:open="expandedSections.goods"
      :title="t('planning.deliveryRequests.lines.title')"
      :summary="[
        t('planning.deliveryRequests.lines.count', draft.lines.length),
        totalWeight ? `${formatNumber(totalWeight, 0)} kg` : ''
      ]"
    >
      <!-- Not on a fuel order (meeting of 7 December): Contenu and Nombre d'unités stay for Transport. -->
      <div v-if="!isFuelForm" class="space-y-3 min-w-0">
        <BaseFormField :label="t('planning.deliveryRequests.form.content')">
          <FormInput v-model="draft.content" :maxlength="200" :disabled="disabled" />
        </BaseFormField>
      </div>
      <div v-if="!isFuelForm" class="space-y-3 min-w-0">
        <BaseFormField
          :label="t('planning.deliveryRequests.form.unitCount', { unit: circuit.countingUnit })"
        >
          <FormInput
            v-model="draft.unitCount"
            type="number"
            :min="0"
            :max="1000000"
            :disabled="disabled"
          />
        </BaseFormField>
      </div>
      <div
        v-if="!isFuelForm"
        class="xl:col-span-2 min-w-0 rounded"
        :class="hasValidationError('lines') ? 'ring-1 ring-destructive' : ''"
        data-field="lines"
      >
        <RecordSubList
          ref="linesList"
          :rows="lineItems"
          :columns="lineColumns"
          row-key="lineNo"
          :sortable="false"
          :empty-text="t('planning.deliveryRequests.lines.empty')"
        >
          <template v-if="!disabled" #toolbar>
            <button
              type="button"
              class="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-card-foreground hover:bg-accent border border-border rounded transition"
              data-testid="line-add"
              @click="addLine"
            >
              <Plus class="w-4 h-4 text-primary" />
              {{ t('planning.deliveryRequests.lines.add') }}
            </button>
          </template>
          <template #cell-no="{ row }">
            <span class="block py-1.5 tabular-nums text-muted-foreground">
              {{ draft.lines.indexOf(asLine(row)) + 1 }}
            </span>
          </template>
          <template #cell-productNo="{ row }">
            <div class="min-w-56">
              <ReferenceLookup
                v-model="asLine(row).productNo"
                :reference-key="productKey"
                :modal-title="t('planning.deliveryRequests.form.productNo')"
                detail-path="/planning/products"
                :disabled="disabled"
                :invalid="hasValidationError('lines') && !asLine(row).productNo"
              />
            </div>
          </template>
          <template #cell-quantity="{ row }">
            <FormInput
              v-model="asLine(row).quantity"
              type="number"
              :min="0.001"
              :max="1000000000"
              :disabled="disabled"
              :invalid="hasValidationError('lines') && !(Number(asLine(row).quantity) > 0)"
            />
          </template>
          <template #cell-weightKg="{ row }">
            <FormInput
              v-model="asLine(row).weightKg"
              type="number"
              :min="0"
              :max="1000000"
              :disabled="disabled"
              :invalid="
                hasValidationError('lines') && !isFuelForm && !(Number(asLine(row).weightKg) > 0)
              "
            />
          </template>
          <template #cell-volumeM3="{ row }">
            <FormInput
              v-model="asLine(row).volumeM3"
              type="number"
              :min="0"
              :max="10000"
              :disabled="disabled"
            />
          </template>
          <!-- The bin on the last column, behind on the right. -->
          <template v-if="!disabled" #actions="{ row }">
            <button
              v-if="draft.lines.length > 1"
              type="button"
              class="cursor-pointer p-2 rounded text-destructive hover:bg-destructive/10"
              :aria-label="t('planning.deliveryRequests.lines.remove')"
              :title="t('planning.deliveryRequests.lines.remove')"
              @click="removeLine(asLine(row).lineNo)"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </template>
        </RecordSubList>
      </div>
      <div
        v-else
        class="xl:col-span-2 min-w-0 rounded"
        :class="hasValidationError('lines') ? 'ring-1 ring-destructive' : ''"
        data-testid="order-lines"
        data-field="lines"
      >
        <div v-if="showLineFilter" class="mb-2 grid gap-2 sm:grid-cols-3">
          <BaseFormField :label="t('planning.deliveryRequests.form.productNo')">
            <FormInput v-model="filterLineProduct" />
          </BaseFormField>
        </div>
        <RecordSubList
          ref="linesList"
          :rows="visibleFuelItems"
          :columns="shownFuelColumns"
          :known-count="fuelItems.length"
          row-key="lineNo"
          :empty-text="t('planning.deliveryRequests.lines.empty')"
        >
          <template #toolbar>
            <ListTools
              v-model:filter-open="showLineFilter"
              :columns="lineToggleable"
              :hidden="hiddenLineColumns"
              :info-lines="[
                t('planning.deliveryRequests.lines.infoCount', { count: visibleFuelItems.length }),
                t('dispatching.tour.infoTotal', { volume: formatNumber(visibleQuantity) })
              ]"
              :can-export="!!visibleFuelItems.length"
              testid-prefix="order-lines"
              @toggle-column="toggleLineColumn"
              @export="exportLines"
            >
              <template #add>
                <button
                  v-if="!disabled"
                  type="button"
                  class="ml-1 cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-card-foreground hover:bg-accent border border-border rounded transition"
                  data-testid="line-add"
                  @click="openLine(null)"
                >
                  <Plus class="w-4 h-4 text-primary" />
                  {{ t('planning.deliveryRequests.lines.add') }}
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
              @click="openLine(asLine(row).lineNo)"
            >
              <PenLine class="w-4 h-4" />
            </button>
            <button
              type="button"
              class="cursor-pointer p-1.5 rounded text-destructive hover:bg-destructive/10"
              :aria-label="t('planning.deliveryRequests.lines.remove')"
              :title="t('planning.deliveryRequests.lines.remove')"
              :data-testid="`line-remove-${row.lineNo}`"
              @click="removeLine(asLine(row).lineNo)"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </template>
        </RecordSubList>
      </div>
    </FormSection>

    <ConfirmDialog
      v-if="isFuelForm"
      :open="lineDialog"
      :title="
        lineEditNo === null
          ? t('planning.deliveryRequests.lines.add')
          : t('planning.deliveryRequests.lines.edit')
      "
      :confirm-label="t('common.confirm')"
      :confirm-disabled="!lineValid"
      :confirm-disabled-hint="t('planning.deliveryRequests.lines.dialogHint')"
      panel-class="max-w-lg"
      @confirm="saveLine"
      @cancel="lineDialog = false"
    >
      <div class="space-y-3">
        <BaseFormField :label="t('planning.deliveryRequests.form.productNo')" required>
          <ReferenceLookup
            v-model="lineDraft.productNo"
            :reference-key="productKey"
            :modal-title="t('planning.deliveryRequests.form.productNo')"
            detail-path="/planning/products"
          />
        </BaseFormField>
        <BaseFormField :label="t('planning.deliveryRequests.form.quantity')" required>
          <FormInput v-model="lineDraft.quantity" type="number" :min="0.001" :max="1000000000" />
        </BaseFormField>
        <BaseFormField :label="t('planning.deliveryRequests.form.weightKg')">
          <FormInput v-model="lineDraft.weightKg" type="number" :min="0" :max="1000000" />
        </BaseFormField>
        <BaseFormField :label="t('planning.deliveryRequests.form.volumeM3')">
          <FormInput v-model="lineDraft.volumeM3" type="number" :min="0" :max="10000" />
        </BaseFormField>
        <BaseFormField
          v-if="withPickup"
          :label="t('planning.deliveryRequests.form.pickupQuantity')"
        >
          <FormInput
            :model-value="lineDraft.pickupQuantity ?? lineDraft.quantity"
            type="number"
            :min="0"
            :max="Number(lineDraft.quantity) || undefined"
            @update:model-value="lineDraft.pickupQuantity = $event === '' ? null : Number($event)"
          />
        </BaseFormField>
      </div>
    </ConfirmDialog>

    <FormSection
      v-model:open="expandedSections.preferences"
      :title="t('planning.deliveryRequests.preferences.title')"
      :summary="[]"
    >
      <p class="xl:col-span-2 text-xs text-muted-foreground">
        {{ t('planning.deliveryRequests.preferences.hint') }}
      </p>
      <div class="space-y-3 min-w-0">
        <BaseFormField :label="t('planning.customers.form.notificationChannel')">
          <OptionsSelect
            :model-value="draft.notificationChannel"
            options-key="notificationChannel"
            :hidden-values="hiddenChannels"
            :disabled="disabled"
            @update:model-value="draft.notificationChannel = String($event) as NotificationChannel"
          />
        </BaseFormField>
        <BaseFormField :label="t('planning.customers.form.preferredSlot')">
          <OptionsSelect
            :model-value="draft.preferredSlot"
            options-key="deliverySlot"
            :disabled="disabled"
            @update:model-value="draft.preferredSlot = String($event) as DeliverySlot"
          />
        </BaseFormField>
        <BaseFormField :label="t('planning.deliveryRequests.form.recipientPhone')">
          <FormInput
            v-model="draft.recipientPhone"
            type="tel"
            :maxlength="30"
            :placeholder="t('planning.deliveryRequests.form.contactFallback')"
            :disabled="disabled"
          />
        </BaseFormField>
        <BaseFormField :label="t('planning.deliveryRequests.form.recipientEmail')">
          <FormInput
            v-model="draft.recipientEmail"
            type="email"
            :maxlength="120"
            :placeholder="t('planning.deliveryRequests.form.contactFallback')"
            :disabled="disabled"
          />
        </BaseFormField>
      </div>
      <div class="space-y-3 min-w-0">
        <BaseFormField :label="t('planning.customers.form.confirmationRequired')">
          <ToggleSwitch v-model="draft.confirmationRequired" :disabled="disabled" />
        </BaseFormField>
        <div class="@container min-w-0">
          <BaseFormField :label="t('planning.deliveryRequests.preferences.fullDeliveryRequired')">
            <ToggleSwitch v-model="draft.fullDeliveryRequired" :disabled="disabled" />
          </BaseFormField>
          <p class="mt-1 text-xs text-muted-foreground @lg:pl-56">
            {{ t('planning.deliveryRequests.preferences.fullDeliveryHint') }}
          </p>
        </div>
      </div>
    </FormSection>

    <AuditFormSection v-if="!isNew" v-model:open="expandedSections.audit" :record="initialData" />
  </div>
</template>
