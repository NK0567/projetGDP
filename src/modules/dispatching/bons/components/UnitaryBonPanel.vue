<script lang="ts" setup>
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { apiErrorMessage } from '@/core/api/apiError'
import { formatNumber } from '@/utils/format'
import { bonApi } from '../api/bonApi'
import type { BonApi, IncidentLists } from '../types/bon.types'

/**
 * A bon made for one order, outside a tour (pickup by the client or pipeline). The dispatcher
 * fills the truck, the driver and, at the depot, the BSL number, the volume picked up, the
 * volume at 15 °C, the temperature and the density; then he confirms, with or without invoicing.
 * An incident with « cancel the bon » archives it.
 */
const props = defineProps<{ bon: BonApi }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()

const unitary = computed(() => props.bon.unitary!)
const open = computed(() => props.bon.status === 'issued')
const busy = ref(false)
const error = ref<string | null>(null)
const choice = ref<'none' | 'confirm' | 'incident'>('none')
const invoice = ref(false)
const lists = ref<IncidentLists | null>(null)

const form = reactive({
  plate: '',
  driverName: '',
  permit: '',
  carrierName: '',
  notes: '',
  bslNo: '',
  docRef: '',
  customsRegime: '',
  destination: '',
  pickedUp: 0,
  volume15: 0,
  temperature: null as number | null,
  density: null as number | null
})
const incident = reactive({ incidentTypeNo: '', reasonTypeNo: '', reasonCodeNo: '', comment: '' })

watch(
  () => props.bon,
  (bon) => {
    const u = bon.unitary!
    Object.assign(form, {
      plate: bon.plate,
      driverName: bon.driverName,
      permit: u.permit,
      carrierName: u.carrierName,
      notes: u.notes,
      bslNo: bon.documentRef,
      docRef: u.docRef,
      customsRegime: u.customsRegime,
      destination: u.destination,
      pickedUp: u.pickedUp,
      volume15: u.volume15,
      temperature: u.temperature,
      density: u.density
    })
  },
  { immediate: true }
)

const codes = computed(() =>
  (lists.value?.reasonCodes ?? []).filter((code) => code.reasonTypeNo === incident.reasonTypeNo)
)

async function run(action: () => Promise<unknown>) {
  busy.value = true
  error.value = null
  try {
    await action()
    choice.value = 'none'
    emit('changed')
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('dispatching.bon.actionError'))
  } finally {
    busy.value = false
  }
}
const save = () =>
  run(() =>
    bonApi.updateUnitary(props.bon.no, {
      ...form,
      pickedUp: Number(form.pickedUp) || 0,
      volume15: Number(form.volume15) || 0,
      temperature: form.temperature === null || String(form.temperature) === '' ? null : Number(form.temperature),
      density: form.density === null || String(form.density) === '' ? null : Number(form.density)
    })
  )
// Saving first, so the confirmation checks what is on screen.
const confirm = () =>
  run(async () => {
    await bonApi.updateUnitary(props.bon.no, {
      ...form,
      pickedUp: Number(form.pickedUp) || 0,
      volume15: Number(form.volume15) || 0,
      temperature: form.temperature === null || String(form.temperature) === '' ? null : Number(form.temperature),
      density: form.density === null || String(form.density) === '' ? null : Number(form.density)
    })
    await bonApi.confirmUnitary(props.bon.no, invoice.value)
  })
async function openIncident() {
  choice.value = 'incident'
  if (!lists.value) {
    try {
      lists.value = await bonApi.incidentLists()
    } catch (cause) {
      error.value = apiErrorMessage(cause, t('dispatching.bon.actionError'))
    }
  }
}
const cancelBon = () => run(() => bonApi.cancelUnitary(props.bon.no, { ...incident }))

const input = 'w-full rounded border border-input bg-background px-2 py-1.5 text-sm disabled:opacity-60'
const button =
  'cursor-pointer inline-flex items-center gap-1 rounded border border-border bg-card px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50'
</script>

<template>
  <div class="space-y-3">
    <p class="text-sm text-muted-foreground">
      {{ t(`dispatching.order.mode.${unitary.mode}`) }} · {{ unitary.requestNo }} ·
      {{ unitary.recipient }} · {{ formatNumber(bon.litres) }} L {{ bon.products }}
    </p>
    <p v-if="error" class="text-sm text-destructive" role="alert">{{ error }}</p>

    <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <label class="text-xs">{{ t('dispatching.bon.plate') }}
        <input v-model="form.plate" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.driver') }}
        <input v-model="form.driverName" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.permit') }}
        <input v-model="form.permit" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.carrier') }}
        <input v-model="form.carrierName" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.bslNo') }}
        <input v-model="form.bslNo" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.docRef') }}
        <input v-model="form.docRef" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.customsRegime') }}
        <input v-model="form.customsRegime" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.destination') }}
        <input v-model="form.destination" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.pickedUp') }}
        <input v-model.number="form.pickedUp" type="number" min="0" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.volume15') }}
        <input v-model.number="form.volume15" type="number" min="0" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.temperature') }}
        <input v-model.number="form.temperature" type="number" step="0.1" :class="input" :disabled="!open" />
      </label>
      <label class="text-xs">{{ t('dispatching.bon.density') }}
        <input v-model.number="form.density" type="number" step="0.001" :class="input" :disabled="!open" />
        <span class="text-muted-foreground">{{ t('dispatching.bon.densityHint') }}</span>
      </label>
    </div>
    <label class="text-xs block">{{ t('dispatching.bon.notes') }}
      <input v-model="form.notes" :class="input" :disabled="!open" />
    </label>

    <p v-if="bon.status === 'confirmed'" class="text-sm text-success">
      {{ unitary.invoiced ? t('dispatching.bon.confirmedInvoiced') : t('dispatching.bon.confirmedNoInvoice') }}
    </p>
    <p v-if="bon.status === 'cancelled' && unitary.incident" class="text-sm text-destructive">
      {{ t('dispatching.bon.cancelledBy', { note: unitary.incident.comment || unitary.incident.reasonCodeNo }) }}
    </p>

    <div v-if="open" class="flex flex-wrap gap-2">
      <button type="button" :class="button" :disabled="busy" @click="save">{{ t('dispatching.bon.save') }}</button>
      <button type="button" :class="button" :disabled="busy" @click="choice = 'confirm'">{{ t('dispatching.bon.validate') }}</button>
      <button type="button" :class="button" :disabled="busy" @click="openIncident">{{ t('dispatching.bon.incident') }}</button>
    </div>

    <div v-if="choice === 'confirm'" class="rounded border border-border p-3 space-y-2">
      <label class="flex items-center gap-2 text-sm">
        <input v-model="invoice" type="radio" :value="false" /> {{ t('dispatching.bon.confirmNoInvoice') }}
      </label>
      <label class="flex items-center gap-2 text-sm">
        <input v-model="invoice" type="radio" :value="true" /> {{ t('dispatching.bon.confirmInvoice') }}
      </label>
      <div class="flex gap-2">
        <button type="button" :class="button" :disabled="busy" @click="confirm">{{ t('dispatching.bon.ok') }}</button>
        <button type="button" :class="button" @click="choice = 'none'">{{ t('dispatching.bon.back') }}</button>
      </div>
    </div>

    <div v-if="choice === 'incident'" class="rounded border border-border p-3 space-y-2">
      <p class="text-sm font-medium">{{ t('dispatching.bon.incidentTitle') }}</p>
      <div class="grid gap-3 sm:grid-cols-3">
        <label class="text-xs">{{ t('dispatching.bon.incidentType') }}
          <select v-model="incident.incidentTypeNo" :class="input">
            <option value="" disabled></option>
            <option v-for="item in lists?.incidentTypes ?? []" :key="item.no" :value="item.no">{{ item.name }}</option>
          </select>
        </label>
        <label class="text-xs">{{ t('dispatching.bon.reasonType') }}
          <select v-model="incident.reasonTypeNo" :class="input" @change="incident.reasonCodeNo = ''">
            <option value="" disabled></option>
            <option v-for="item in lists?.reasonTypes ?? []" :key="item.no" :value="item.no">{{ item.name }}</option>
          </select>
        </label>
        <label class="text-xs">{{ t('dispatching.bon.reasonCode') }}
          <select v-model="incident.reasonCodeNo" :class="input">
            <option value="" disabled></option>
            <option v-for="item in codes" :key="item.no" :value="item.no">{{ item.name }}</option>
          </select>
        </label>
      </div>
      <label class="text-xs block">{{ t('dispatching.bon.notes') }}
        <input v-model="incident.comment" :class="input" />
      </label>
      <p class="text-xs text-muted-foreground">{{ t('dispatching.bon.cancelWarning') }}</p>
      <div class="flex gap-2">
        <button
          type="button"
          :class="button"
          :disabled="busy || !incident.incidentTypeNo || !incident.reasonTypeNo || !incident.reasonCodeNo"
          @click="cancelBon"
        >
          {{ t('dispatching.bon.cancelBon') }}
        </button>
        <button type="button" :class="button" @click="choice = 'none'">{{ t('dispatching.bon.back') }}</button>
      </div>
    </div>
  </div>
</template>
