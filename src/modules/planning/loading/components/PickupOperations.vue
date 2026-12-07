<script lang="ts" setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRightLeft, Ban, Truck, Warehouse } from '@lucide/vue'
import { apiErrorMessage } from '@/core/api/apiError'
import { tourApi } from '@/modules/dispatching/tours/api/tourApi'
import type { TourOptionsApi } from '@/modules/dispatching/tours/types/tour.types'
import { formatDate, formatNumber } from '@/utils/format'
import {
  pickupApi,
  type DeviationCandidateApi,
  type IncidentListsApi,
  type VehicleCandidateApi
} from '../api/pickupApi'
import type { PickupNoteApi } from '../types/pickup.types'
import { incidentTypeFor } from '../domain/incidents'
import IncidentReasonFields from './IncidentReasonFields.vue'

/**
 * The operations that are the only way to change a validated plan, each traced (TRS01-US23):
 * another vehicle or pickup site (TRS01-US24), a note cancelled by an incident (TRS01-US25), a
 * delivery deviated to another recipient or sent back to the depot (TRS01-US26).
 */
const props = defineProps<{
  note: PickupNoteApi
  fleet: boolean
  /** Only the windows: the buttons are on the card (a bon is cancelled or deviated as a whole). */
  headless?: boolean
}>()
const emit = defineEmits<{ changed: [note: PickupNoteApi] }>()
const { t } = useI18n()

const busy = ref(false)
const error = ref<string | null>(null)
const options = ref<TourOptionsApi | null>(null)
const lists = ref<IncidentListsApi | null>(null)
const dialog = ref<'vehicle' | 'site' | 'cancel' | 'deviate' | null>(null)
const pointNo = ref('')
/** The deliveries of the bon concerned, with where each goes when it is deviated. */
const concerned = ref<
  { pointNo: string; label: string; candidates: DeviationCandidateApi[]; target: string }[]
>([])

const vehicleNo = ref('')
const trailerNo = ref<string | null>(null)
const driverNo = ref('')
const candidate = ref<VehicleCandidateApi | null>(null)
const siteNo = ref('')
const incident = ref({ reasonTypeNo: '', reasonCodeNo: '', comment: '' })

const buttonClass =
  'cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 text-sm text-card-foreground hover:bg-accent border border-border rounded transition disabled:opacity-60'
const inputClass = 'w-full h-9 px-2 text-sm border border-border rounded bg-background'

const open = computed(
  () => props.note.status !== 'confirmed' || props.note.orderStatus === 'in_progress'
)

/* An empty point means the whole bon: every delivery still open is cancelled or deviated. */
async function prepare(kind: 'vehicle' | 'site' | 'cancel' | 'deviate', point = '') {
  error.value = null
  pointNo.value = point
  const open = props.note.deliveries.filter(
    (delivery) => delivery.state === 'open' && (!point || delivery.pointNo === point)
  )
  try {
    if ((kind === 'vehicle' || kind === 'site') && !options.value) {
      options.value = await tourApi.options()
    }
    if ((kind === 'cancel' || kind === 'deviate') && !lists.value) {
      lists.value = await pickupApi.incidentLists(props.note.orderNo)
    }
    concerned.value = []
    if (kind === 'deviate') {
      for (const delivery of open) {
        const candidates = await pickupApi.deviationCandidates(props.note.orderNo, delivery.pointNo)
        concerned.value.push({
          pointNo: delivery.pointNo,
          label: `${delivery.recipientName || delivery.deliveryPointName} · ${delivery.products}`,
          candidates,
          target: candidates[0]?.requestNo ?? 'depot'
        })
      }
    }
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('planning.pickup.saveError'))
    return
  }
  vehicleNo.value = ''
  trailerNo.value = null
  driverNo.value = ''
  candidate.value = null
  siteNo.value = props.note.pickupSiteNo
  incident.value = { reasonTypeNo: '', reasonCodeNo: '', comment: '' }
  dialog.value = kind
}
defineExpose({ prepare })

async function pickVehicle() {
  candidate.value = null
  if (!vehicleNo.value) return
  try {
    candidate.value = await pickupApi.vehicleCandidate(props.note.orderNo, vehicleNo.value)
    trailerNo.value = candidate.value.trailerNo
    driverNo.value = candidate.value.driverNo ?? ''
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('planning.pickup.saveError'))
  }
}

const valid = computed(() => {
  if (dialog.value === 'vehicle') return !!vehicleNo.value && !!driverNo.value
  if (dialog.value === 'site') return !!siteNo.value && siteNo.value !== props.note.pickupSiteNo
  const filled = !!incident.value.reasonTypeNo && !!incident.value.reasonCodeNo
  return dialog.value === 'deviate' ? filled && concerned.value.every((c) => !!c.target) : filled
})

async function confirm() {
  busy.value = true
  error.value = null
  try {
    const no = props.note.orderNo
    let note: PickupNoteApi
    if (dialog.value === 'vehicle') {
      note = await pickupApi.changeVehicle(no, {
        vehicleNo: vehicleNo.value,
        trailerNo: trailerNo.value,
        driverNo: driverNo.value
      })
    } else if (dialog.value === 'site') {
      note = await pickupApi.changeSite(no, siteNo.value)
    } else if (dialog.value === 'cancel') {
      const sent = {
        ...incident.value,
        incidentTypeNo: incidentTypeFor('cancel', lists.value?.incidentTypes ?? [])
      }
      const points = pointNo.value
        ? [pointNo.value]
        : props.note.deliveries.filter((d) => d.state === 'open').map((d) => d.pointNo)
      note = props.note
      for (const point of points) note = await pickupApi.cancelDelivery(no, point, sent)
    } else {
      const sent = {
        ...incident.value,
        incidentTypeNo: incidentTypeFor('deviate', lists.value?.incidentTypes ?? [])
      }
      note = props.note
      for (const one of concerned.value) {
        note = await pickupApi.deviate(no, one.pointNo, {
          ...sent,
          ...(one.target === 'depot' ? { toDepot: true } : { requestNo: one.target })
        })
      }
    }
    dialog.value = null
    emit('changed', note)
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('planning.pickup.saveError'))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="space-y-2">
    <FormAlerts v-if="!dialog && !headless" :error="error" @clear:error="error = null" />
    <div v-if="open && !headless" class="flex flex-wrap gap-2">
      <button
        v-if="fleet"
        type="button"
        :class="buttonClass"
        :disabled="busy"
        @click="prepare('vehicle')"
      >
        <Truck class="w-4 h-4 text-primary" /> {{ t('planning.pickup.ops.changeVehicle') }}
      </button>
      <button
        v-if="note.status !== 'confirmed'"
        type="button"
        :class="buttonClass"
        :disabled="busy"
        @click="prepare('site')"
      >
        <Warehouse class="w-4 h-4 text-primary" /> {{ t('planning.pickup.ops.changeSite') }}
      </button>
    </div>
    <div v-if="!headless" class="rounded border border-border divide-y divide-border text-sm">
      <p class="px-3 py-1.5 text-xs font-medium text-muted-foreground">
        {{ t('planning.pickup.ops.deliveries') }}
      </p>
      <div
        v-for="delivery in note.deliveries"
        :key="delivery.pointNo"
        class="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
      >
        <span>
          {{ delivery.recipientName || delivery.deliveryPointName }}
          <span class="text-muted-foreground">· {{ delivery.products }}</span>
          <StatusPill
            class="ml-1"
            :label="
              t(`planning.pickup.ops.state.${delivery.state}`, {
                no: delivery.deviatedToRequestNo ?? ''
              })
            "
            :tone="
              delivery.state === 'open' ? 'info' : delivery.state === 'done' ? 'success' : 'warning'
            "
          />
        </span>
        <span v-if="delivery.state === 'open'" class="flex gap-1">
          <button
            type="button"
            :class="buttonClass"
            :disabled="busy"
            @click="prepare('cancel', delivery.pointNo)"
          >
            <Ban class="w-4 h-4 text-destructive" /> {{ t('planning.pickup.ops.cancel') }}
          </button>
          <button
            type="button"
            :class="buttonClass"
            :disabled="busy"
            @click="prepare('deviate', delivery.pointNo)"
          >
            <ArrowRightLeft class="w-4 h-4 text-primary" /> {{ t('planning.pickup.ops.deviate') }}
          </button>
        </span>
      </div>
    </div>

    <ConfirmDialog
      :open="!!dialog"
      :title="
        dialog
          ? t(
              `planning.pickup.ops.${
                dialog === 'vehicle'
                  ? 'changeVehicle'
                  : dialog === 'site'
                    ? 'changeSite'
                    : headless && !pointNo
                      ? `${dialog}Bon`
                      : dialog
              }`
            )
          : ''
      "
      :confirm-label="t('common.confirm')"
      :confirm-disabled="!valid"
      :confirm-disabled-hint="t('planning.pickup.ops.incomplete')"
      :loading="busy"
      panel-class="max-w-lg"
      @confirm="confirm"
      @cancel="dialog = null"
    >
      <div class="space-y-3">
        <FormAlerts :error="error" @clear:error="error = null" />
        <template v-if="dialog === 'vehicle'">
          <BaseFormField :label="t('planning.preparation.vehicle')" required>
            <select v-model="vehicleNo" :class="inputClass" @change="pickVehicle">
              <option value="" disabled>{{ t('planning.preparation.vehicle') }}</option>
              <option v-for="item in options?.vehicles ?? []" :key="item.no" :value="item.no">
                {{ item.plate }} · {{ item.typeName }}
              </option>
            </select>
          </BaseFormField>
          <BaseFormField :label="t('planning.preparation.trailer')">
            <select v-model="trailerNo" :class="inputClass">
              <option :value="null">{{ t('planning.preparation.noTrailer') }}</option>
              <option
                v-for="item in (options?.vehicles ?? []).filter((v) => v.carriesGoods)"
                :key="item.no"
                :value="item.no"
              >
                {{ item.plate }} · {{ item.typeName }}
              </option>
            </select>
          </BaseFormField>
          <BaseFormField :label="t('planning.preparation.driver')" required>
            <select v-model="driverNo" :class="inputClass">
              <option value="" disabled>{{ t('planning.preparation.noDriver') }}</option>
              <option v-for="item in options?.drivers ?? []" :key="item.no" :value="item.no">
                {{ item.name }}
              </option>
            </select>
          </BaseFormField>
          <p v-if="candidate" class="text-xs text-muted-foreground">
            {{
              t('planning.pickup.ops.candidate', {
                driver: candidate.driverName || '-',
                licence: candidate.licenceNo || '-',
                expiry: formatDate(candidate.licenceExpiry),
                carrier: candidate.carrierName || t('planning.pickup.ops.ownFleet')
              })
            }}
          </p>
        </template>
        <BaseFormField v-else-if="dialog === 'site'" :label="t('planning.pickup.site')" required>
          <select v-model="siteNo" :class="inputClass">
            <option v-for="depot in options?.depots ?? []" :key="depot.no" :value="depot.no">
              {{ depot.name }}
            </option>
          </select>
        </BaseFormField>
        <template v-else-if="dialog">
          <IncidentReasonFields v-model="incident" :lists="lists" />
          <template v-if="dialog === 'deviate'">
            <BaseFormField
              v-for="one in concerned"
              :key="one.pointNo"
              :label="concerned.length > 1 ? one.label : t('planning.pickup.ops.target')"
              required
            >
              <select v-model="one.target" :class="inputClass">
                <option
                  v-for="item in one.candidates"
                  :key="item.requestNo"
                  :value="item.requestNo"
                >
                  {{ item.requestNo }} · {{ item.recipientName }} · {{ item.productName }}
                  {{ formatNumber(item.quantity) }}
                </option>
                <option value="depot">{{ t('planning.pickup.ops.toDepot') }}</option>
              </select>
              <p v-if="!one.candidates.length" class="text-xs text-muted-foreground mt-1">
                {{ t('planning.pickup.ops.noCandidate') }}
              </p>
            </BaseFormField>
          </template>
        </template>
      </div>
    </ConfirmDialog>
  </div>
</template>
