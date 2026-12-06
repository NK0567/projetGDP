<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { apiErrorMessage } from '@/core/api/apiError'
import { useReferenceStore } from '@/stores/referenceStore'
import type { FetchFnParams } from '@/components/ui/table-lookup/TableLookupModal.vue'
import { fetchPaginatedLocal } from '@/utils/tableLookupLocalFetch'
import { pickupApi, type DeviationCandidateApi } from '@/modules/planning/loading/api/pickupApi'
import {
  INCIDENT_CANCEL,
  INCIDENT_DEVIATION,
  INCIDENT_TRUCK
} from '@/modules/planning/loading/domain/incidents'
import type { PickupNoteApi } from '@/modules/planning/loading/types/pickup.types'
import { useDispatchingRules } from '@/modules/dispatching/settings/useDispatchingRules'
import { bonApi } from '../api/bonApi'
import type { BonApi } from '../types/bon.types'

/**
 * « Nouvel incident », opened by « Signaler un incident » on the bon (GU Logistique Livraison,
 * 2.4.3 and 2.4.4). One window for the three things that can happen to a bon: it is cancelled,
 * one of its deliveries is deviated to another order, or its truck is changed. The type of
 * incident tells which block follows: « Nouveau camion » or « Nouvelle commande ».
 */
const props = defineProps<{
  open: boolean
  bon: BonApi
  /** The pickup note of a tour bon; null for a bon made for one order. */
  note: PickupNoteApi | null
}>()
const emit = defineEmits<{ close: []; done: [] }>()

const { t } = useI18n()
const references = useReferenceStore()

const incidentTypeNo = ref('')
const reasonTypeNo = ref('')
const reasonCodeNo = ref('')
const comment = ref('')
const vehicleNo = ref('')
const truckDriver = ref<string | null>(null)
const truckChecked = ref(false)
const pointNo = ref('')
const requestNo = ref('')
const candidates = ref<DeviationCandidateApi[]>([])
const asking = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)

const openDeliveries = computed(() =>
  (props.note?.deliveries ?? []).filter((delivery) => delivery.state === 'open')
)
const isTour = computed(() => props.bon.kind === 'tour')

/* What can be reported depends on the bon: a bon of one order has no delivery to deviate. */
const hiddenTypes = computed(() =>
  references
    .getItems('incidentTypes')
    .map((item) => item.code)
    .filter(
      (code) =>
        (code === INCIDENT_DEVIATION && (!isTour.value || !openDeliveries.value.length)) ||
        ![INCIDENT_CANCEL, INCIDENT_DEVIATION, INCIDENT_TRUCK].includes(code)
    )
)
const otherReasonCodes = computed(() =>
  references
    .getItems('incidentReasonCodes')
    .filter((item) => item.parentCode !== reasonTypeNo.value)
    .map((item) => item.code)
)

const isCancel = computed(() => incidentTypeNo.value === INCIDENT_CANCEL)
const isDeviation = computed(() => incidentTypeNo.value === INCIDENT_DEVIATION)
const isTruck = computed(() => incidentTypeNo.value === INCIDENT_TRUCK)
const cancelBon = computed(() => isCancel.value)

watch(
  () => props.open,
  (value) => {
    if (!value) return
    incidentTypeNo.value = ''
    reasonTypeNo.value = ''
    reasonCodeNo.value = ''
    comment.value = ''
    vehicleNo.value = ''
    pointNo.value = openDeliveries.value.length === 1 ? openDeliveries.value[0]!.pointNo : ''
    requestNo.value = ''
    candidates.value = []
    asking.value = false
    error.value = null
  }
)
watch(incidentTypeNo, (value) => {
  comment.value =
    value === INCIDENT_CANCEL
      ? t('dispatching.bon.incident.noteCancel')
      : value === INCIDENT_DEVIATION
        ? t('dispatching.bon.incident.noteDeviation')
        : ''
})
watch(reasonTypeNo, () => (reasonCodeNo.value = ''))

/* Code camion: its driver is shown, and a truck without a driver cannot be taken. */
watch(vehicleNo, async (value) => {
  truckDriver.value = null
  truckChecked.value = false
  if (!value) return
  try {
    const truck = await bonApi.truck(value)
    if (vehicleNo.value !== value) return
    truckDriver.value = truck.driverName || null
    truckChecked.value = true
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('dispatching.bon.actionError'))
  }
})

/* The deliveries of the bon, and for the one picked the orders it can go to. */
const deliveryRows = computed(() =>
  openDeliveries.value.map((delivery) => ({
    code: delivery.pointNo,
    label: `${delivery.recipientName || delivery.deliveryPointName} · ${delivery.products}`,
    recipient: delivery.recipientName,
    point: delivery.deliveryPointName,
    products: delivery.products
  }))
)
const deliveryLabel = computed(
  () => deliveryRows.value.find((row) => row.code === pointNo.value)?.label ?? ''
)
const fetchDeliveries = async (params: FetchFnParams) =>
  fetchPaginatedLocal(deliveryRows.value, params, ['recipient', 'point', 'products'])
const deliveryColumns = computed(() => [
  { key: 'recipient', label: t('planning.pickup.recipient') },
  { key: 'point', label: t('dispatching.tour.col.deliveryPoint') },
  { key: 'products', label: t('planning.pickup.product') }
])

async function loadCandidates() {
  requestNo.value = ''
  candidates.value = []
  if (!pointNo.value || !props.note) return
  try {
    candidates.value = await pickupApi.deviationCandidates(props.note.orderNo, pointNo.value)
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('dispatching.bon.actionError'))
  }
}
watch([pointNo, isDeviation], () => isDeviation.value && void loadCandidates())

const { rules, load: loadRules } = useDispatchingRules()
void loadRules()

const orderRows = computed(() => [
  ...candidates.value.map((item) => ({
    code: item.requestNo,
    label: `${item.requestNo} · ${item.recipientName}`,
    recipient: item.recipientName,
    product: item.productName,
    quantity: `${item.quantity}`
  })),
  // The dispatching settings may take the return to the depot out of the destinations.
  ...(rules.value.deviation.allowDepotReturn
    ? [
        {
          code: 'depot',
          label: t('planning.pickup.ops.toDepot'),
          recipient: t('planning.pickup.ops.toDepot'),
          product: '',
          quantity: ''
        }
      ]
    : [])
])
const orderLabel = computed(
  () => orderRows.value.find((row) => row.code === requestNo.value)?.label ?? ''
)
const fetchOrders = async (params: FetchFnParams) =>
  fetchPaginatedLocal(orderRows.value, params, ['code', 'recipient', 'product'])
const orderColumns = computed(() => [
  { key: 'code', label: t('dispatching.bon.order'), width: '130px' },
  { key: 'recipient', label: t('planning.pickup.recipient') },
  { key: 'product', label: t('planning.pickup.product') }
])

const valid = computed(
  () =>
    !!incidentTypeNo.value &&
    !!reasonTypeNo.value &&
    !!reasonCodeNo.value &&
    (!isTruck.value || (!!vehicleNo.value && !!truckDriver.value)) &&
    (!isDeviation.value || (!!pointNo.value && !!requestNo.value))
)

function validate() {
  error.value = null
  if (isCancel.value) asking.value = true
  else void apply()
}

async function apply() {
  asking.value = false
  busy.value = true
  error.value = null
  const body = {
    incidentTypeNo: incidentTypeNo.value,
    reasonTypeNo: reasonTypeNo.value,
    reasonCodeNo: reasonCodeNo.value,
    comment: comment.value
  }
  try {
    if (!props.note) {
      await bonApi.incidentUnitary(props.bon.no, {
        ...body,
        cancelBon: cancelBon.value,
        vehicleNo: isTruck.value ? vehicleNo.value : undefined
      })
    } else if (isCancel.value) {
      for (const delivery of openDeliveries.value) {
        await pickupApi.cancelDelivery(props.note.orderNo, delivery.pointNo, body)
      }
    } else if (isDeviation.value) {
      await pickupApi.deviate(props.note.orderNo, pointNo.value, {
        ...body,
        ...(requestNo.value === 'depot' ? { toDepot: true } : { requestNo: requestNo.value })
      })
    } else {
      const found = await pickupApi.vehicleCandidate(props.note.orderNo, vehicleNo.value)
      await pickupApi.changeVehicle(props.note.orderNo, {
        vehicleNo: vehicleNo.value,
        keepTrailer: true,
        driverNo: found.driverNo ?? '',
        ...body
      } as unknown as Parameters<typeof pickupApi.changeVehicle>[1])
    }
    emit('done')
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('dispatching.bon.actionError'))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ConfirmDialog
    :open="open && !asking"
    :title="t('dispatching.bon.incident.title')"
    :confirm-label="t('dispatching.bon.incident.validate')"
    :cancel-label="t('dispatching.bon.incident.close')"
    :confirm-disabled="!valid"
    :confirm-disabled-hint="t('planning.pickup.ops.incomplete')"
    :loading="busy"
    panel-class="max-w-3xl"
    @confirm="validate"
    @cancel="emit('close')"
  >
    <div class="space-y-4">
      <FormAlerts :error="error" @clear:error="error = null" />
      <div class="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3">
        <div class="space-y-3 min-w-0">
          <BaseFormField :label="t('dispatching.bon.incident.type')" required>
            <ReferenceLookup
              v-model="incidentTypeNo"
              reference-key="incidentTypes"
              :modal-title="t('dispatching.bon.incident.type')"
              :exclude-codes="hiddenTypes"
            />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.incident.reasonType')" required>
            <ReferenceLookup
              v-model="reasonTypeNo"
              reference-key="incidentReasonTypes"
              :modal-title="t('dispatching.bon.incident.reasonType')"
            />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.incident.reasonCode')" required>
            <ReferenceLookup
              v-model="reasonCodeNo"
              reference-key="incidentReasonCodes"
              :modal-title="t('dispatching.bon.incident.reasonCode')"
              :exclude-codes="otherReasonCodes"
              :disabled="!reasonTypeNo"
            />
          </BaseFormField>
        </div>
        <div class="space-y-3 min-w-0">
          <BaseFormField :label="t('dispatching.bon.incident.cancelBon')">
            <ToggleSwitch :model-value="cancelBon" disabled />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.incident.notes')">
            <FormTextarea v-model="comment" :rows="3" :maxlength="200" />
          </BaseFormField>
        </div>
      </div>

      <section v-if="isTruck" class="space-y-3">
        <h4 class="text-base font-semibold text-card-foreground border-b border-border pb-1">
          {{ t('dispatching.bon.incident.newTruck') }}
        </h4>
        <BaseFormField :label="t('dispatching.bon.incident.newTruck')" required>
          <ReferenceLookup
            v-model="vehicleNo"
            reference-key="motorizedVehicles"
            :modal-title="t('dispatching.bon.incident.newTruck')"
            detail-path="/fleet/vehicles"
          />
          <p
            v-if="truckChecked"
            class="text-xs mt-1"
            :class="truckDriver ? 'text-muted-foreground' : 'text-destructive'"
          >
            {{
              truckDriver
                ? t('dispatching.bon.incident.truckDriver', { name: truckDriver })
                : t('dispatching.bon.incident.noDriver')
            }}
          </p>
        </BaseFormField>
      </section>

      <section v-if="isDeviation" class="space-y-3">
        <h4 class="text-base font-semibold text-card-foreground border-b border-border pb-1">
          {{ t('dispatching.bon.incident.newOrder') }}
        </h4>
        <BaseFormField :label="t('dispatching.bon.incident.delivery')" required>
          <TableLookupField
            :code="pointNo"
            :name="deliveryLabel"
            :columns="deliveryColumns"
            value-key="code"
            name-key="label"
            :fetch-fn="fetchDeliveries"
            :fetch-on-mount="false"
            :modal-title="t('dispatching.bon.incident.delivery')"
            @update:code="pointNo = $event"
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.incident.newOrder')" required>
          <TableLookupField
            :code="requestNo"
            :name="orderLabel"
            :columns="orderColumns"
            value-key="code"
            name-key="label"
            :fetch-fn="fetchOrders"
            :fetch-on-mount="false"
            :disabled="!pointNo"
            :modal-title="t('dispatching.bon.incident.newOrder')"
            @update:code="requestNo = $event"
          />
          <p v-if="pointNo && !candidates.length" class="text-xs text-muted-foreground mt-1">
            {{ t('planning.pickup.ops.noCandidate') }}
          </p>
        </BaseFormField>
      </section>
    </div>
  </ConfirmDialog>

  <ConfirmDialog
    :open="open && asking"
    :title="t('dispatching.bon.incident.cancelTitle')"
    :message="t('dispatching.bon.incident.cancelAsk')"
    confirm-first
    :confirm-label="t('common.yes')"
    :cancel-label="t('common.no')"
    destructive
    :loading="busy"
    @confirm="apply"
    @cancel="asking = false"
  >
    <span />
  </ConfirmDialog>
</template>
