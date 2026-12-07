<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { FUEL_DELIVERY_MODES, type FuelDeliveryMode } from '@/modules/dispatching/shared/fuelScope'
import { useI18n } from 'vue-i18n'
import { Plus, Trash2 } from '@lucide/vue'
import { useEntityForm, type FormValidationError } from '@/composables/useEntityForm'
import { useFormValidationUi } from '@/composables/useFormValidationUi'
import { deliveryPointService } from '@/modules/planning/delivery-points'
import { customerService } from '@/modules/planning/customers'
import PaginationBar from '@/components/shared/PaginationBar.vue'
import { formatNumber } from '@/utils/format'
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
    lines: [emptyLine(1)] as DeliveryRequestLine[],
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

function addLine() {
  const next = draft.lines.reduce((max, line) => Math.max(max, line.lineNo), 0) + 1
  draft.lines = [...draft.lines, emptyLine(next)]
}
function removeLine(lineNo: number) {
  draft.lines = draft.lines.filter((line) => line.lineNo !== lineNo)
}

/* Meeting of 7 December: in the fuel order card the lines are a real table, paginated like every
 * list, and the fields only come back when the order is edited. */
const tableMode = computed(() => isFuelForm && props.disabled)
const lineRows = computed(() => (props.initialData.lines ?? []) as DeliveryRequestLineApi[])
const linePage = ref(1)
const lineLimit = ref(5)
const linePages = computed(() => Math.max(1, Math.ceil(lineRows.value.length / lineLimit.value)))
const pagedLines = computed(() => {
  const page = Math.min(linePage.value, linePages.value)
  return lineRows.value.slice((page - 1) * lineLimit.value, page * lineLimit.value)
})
function setLineLimit(limit: number) {
  lineLimit.value = limit
  linePage.value = 1
}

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
      <div v-if="tableMode" class="xl:col-span-2 min-w-0" data-testid="order-lines">
        <div class="border border-border rounded overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-muted/40 text-xs text-muted-foreground">
                <th class="px-3 py-2 text-left font-semibold">
                  {{ t('planning.deliveryRequests.form.productNo') }}
                </th>
                <th class="px-3 py-2 text-right font-semibold">
                  {{ t('planning.deliveryRequests.form.quantity') }}
                </th>
                <th class="px-3 py-2 text-right font-semibold">
                  {{ t('planning.deliveryRequests.form.weightKg') }}
                </th>
                <th class="px-3 py-2 text-right font-semibold">
                  {{ t('planning.deliveryRequests.form.volumeM3') }}
                </th>
                <th v-if="withPickup" class="px-3 py-2 text-right font-semibold">
                  {{ t('planning.deliveryRequests.form.pickupQuantity') }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              <tr v-for="line in pagedLines" :key="line.lineNo">
                <td class="px-3 py-2">{{ line.productName }}</td>
                <td class="px-3 py-2 text-right tabular-nums">
                  {{ formatNumber(line.quantity) }} {{ line.unit }}
                </td>
                <td class="px-3 py-2 text-right tabular-nums">
                  {{ line.weightKg == null ? '-' : formatNumber(line.weightKg) }}
                </td>
                <td class="px-3 py-2 text-right tabular-nums">
                  {{ line.volumeM3 == null ? '-' : formatNumber(line.volumeM3) }}
                </td>
                <td v-if="withPickup" class="px-3 py-2 text-right tabular-nums">
                  {{ formatNumber(line.pickupQuantity ?? line.quantity) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <PaginationBar
          :page="linePage"
          :total-pages="linePages"
          :total="lineRows.length"
          :limit="lineLimit"
          :page-size-options="[5, 10, 20]"
          @update:page="linePage = $event"
          @update:limit="setLineLimit"
        />
      </div>
      <div v-else class="xl:col-span-2 min-w-0" data-field="lines">
        <div v-if="!disabled" class="mb-2 flex justify-end">
          <button
            type="button"
            class="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-card-foreground hover:bg-accent border border-border rounded transition"
            data-testid="line-add"
            @click="addLine"
          >
            <Plus class="w-4 h-4 text-primary" />
            {{ t('planning.deliveryRequests.lines.add') }}
          </button>
        </div>
        <div
          class="border rounded overflow-x-auto"
          :class="hasValidationError('lines') ? 'border-destructive' : 'border-border'"
        >
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-muted/40 text-xs text-muted-foreground">
                <th class="px-3 py-2 w-10 text-right font-semibold">#</th>
                <th class="px-3 py-2 text-left font-semibold">
                  {{ t('planning.deliveryRequests.form.productNo') }} *
                </th>
                <th class="px-3 py-2 text-right font-semibold w-36">
                  {{ t('planning.deliveryRequests.form.quantity') }} *
                </th>
                <th class="px-3 py-2 text-right font-semibold w-32">
                  {{ t('planning.deliveryRequests.form.weightKg') }}{{ isFuelForm ? '' : ' *' }}
                </th>
                <th class="px-3 py-2 text-right font-semibold w-32">
                  {{ t('planning.deliveryRequests.form.volumeM3') }}
                </th>
                <th v-if="withPickup" class="px-3 py-2 text-right font-semibold w-36">
                  {{ t('planning.deliveryRequests.form.pickupQuantity') }}
                </th>
                <th v-if="!disabled" class="w-10" />
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(line, index) in draft.lines"
                :key="line.lineNo"
                class="border-t border-border align-top"
              >
                <td class="px-3 py-3 text-right tabular-nums text-muted-foreground">
                  {{ index + 1 }}
                </td>
                <td class="px-2 py-1.5 min-w-56">
                  <ReferenceLookup
                    v-model="line.productNo"
                    :reference-key="productKey"
                    :modal-title="t('planning.deliveryRequests.form.productNo')"
                    detail-path="/planning/products"
                    :disabled="disabled"
                    :invalid="hasValidationError('lines') && !line.productNo"
                  />
                </td>
                <td class="px-2 py-1.5">
                  <FormInput
                    v-model="line.quantity"
                    type="number"
                    :min="0.001"
                    :max="1000000000"
                    :disabled="disabled"
                    :invalid="hasValidationError('lines') && !(Number(line.quantity) > 0)"
                  />
                </td>
                <td class="px-2 py-1.5">
                  <FormInput
                    v-model="line.weightKg"
                    type="number"
                    :min="0"
                    :max="1000000"
                    :disabled="disabled"
                    :invalid="
                      hasValidationError('lines') && !isFuelForm && !(Number(line.weightKg) > 0)
                    "
                  />
                </td>
                <td class="px-2 py-1.5">
                  <FormInput
                    v-model="line.volumeM3"
                    type="number"
                    :min="0"
                    :max="10000"
                    :disabled="disabled"
                  />
                </td>
                <td v-if="withPickup" class="px-2 py-1.5">
                  <FormInput
                    :model-value="line.pickupQuantity ?? line.quantity"
                    type="number"
                    :min="0"
                    :max="Number(line.quantity) || undefined"
                    :disabled="disabled"
                    data-testid="line-pickup-quantity"
                    @update:model-value="
                      line.pickupQuantity = $event === '' ? null : Number($event)
                    "
                  />
                </td>
                <td v-if="!disabled" class="px-1 py-1.5 text-center">
                  <button
                    v-if="draft.lines.length > 1"
                    type="button"
                    class="cursor-pointer p-2 rounded text-destructive hover:bg-destructive/10"
                    :aria-label="t('planning.deliveryRequests.lines.remove')"
                    :title="t('planning.deliveryRequests.lines.remove')"
                    @click="removeLine(line.lineNo)"
                  >
                    <Trash2 class="w-4 h-4" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </FormSection>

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
