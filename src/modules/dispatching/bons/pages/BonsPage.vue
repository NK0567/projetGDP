<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ChevronRight } from '@lucide/vue'
import { apiErrorMessage } from '@/core/api/apiError'
import { formatDateTime, formatNumber } from '@/utils/format'
import TransportOrderPickupPanel from '@/modules/planning/loading/components/TransportOrderPickupPanel.vue'
import { bonApi } from '../api/bonApi'
import UnitaryBonPanel from '../components/UnitaryBonPanel.vue'
import type { BonApi, BonCandidateApi, BonStatus } from '../types/bon.types'

/**
 * The bons of the validated tours, one per truck. The dispatcher follows each bon from issued
 * to confirmed: pickup at the depot (BSL, volume at 15 °C, temperature, density), then delivery
 * by station. An incident (cancel the bon, deviate a delivery, change the truck) is handled
 * from the bon itself.
 */
const { t } = useI18n()
const route = useRoute()

type BonTab = 'open' | 'confirmed' | 'cancelled'
const TABS: BonTab[] = ['open', 'confirmed', 'cancelled']
const TAB_STATUSES: Record<BonTab, BonStatus[]> = {
  open: ['issued', 'sent'],
  confirmed: ['confirmed'],
  cancelled: ['cancelled']
}
const TONES: Record<BonStatus, 'neutral' | 'warning' | 'success' | 'danger'> = {
  issued: 'neutral',
  sent: 'warning',
  confirmed: 'success',
  cancelled: 'danger'
}

const bons = ref<BonApi[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const tab = ref<BonTab>('open')
const openNo = ref<string | null>(null)
/* « Créer un enlèvement »: a bon for one order picked up by the client or sent by pipeline. */
const candidates = ref<BonCandidateApi[]>([])
const creating = ref(false)
const pickRequestNo = ref('')
const pickQuantity = ref(0)
const createBusy = ref(false)
const pickCandidate = computed(() => candidates.value.find((item) => item.requestNo === pickRequestNo.value))
async function startCreate() {
  creating.value = true
  try {
    candidates.value = await bonApi.candidates()
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('dispatching.bon.loadError'))
  }
}
function onPick() {
  pickQuantity.value = pickCandidate.value?.quantity ?? 0
}
async function createPickup() {
  createBusy.value = true
  error.value = null
  try {
    const bon = await bonApi.createUnitary(pickRequestNo.value, pickQuantity.value)
    creating.value = false
    pickRequestNo.value = ''
    tab.value = 'open'
    await load()
    openNo.value = bon.no
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('dispatching.bon.actionError'))
  } finally {
    createBusy.value = false
  }
}
const tourFilter = computed(() => (typeof route.query.tour === 'string' ? route.query.tour : ''))

const shown = computed(() =>
  bons.value.filter(
    (bon) =>
      TAB_STATUSES[tab.value].includes(bon.status) && (!tourFilter.value || bon.tourNo === tourFilter.value)
  )
)
const countOf = (value: BonTab) =>
  bons.value.filter(
    (bon) =>
      TAB_STATUSES[value].includes(bon.status) && (!tourFilter.value || bon.tourNo === tourFilter.value)
  ).length

async function load() {
  loading.value = true
  error.value = null
  try {
    bons.value = await bonApi.list()
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('dispatching.bon.loadError'))
  } finally {
    loading.value = false
  }
}
const toggle = (no: string) => (openNo.value = openNo.value === no ? null : no)

onMounted(load)
</script>

<template>
  <div class="px-2 py-4 space-y-4">
    <header>
      <h1 class="text-xl font-semibold text-card-foreground">{{ t('dispatching.bon.title') }}</h1>
      <p class="text-sm text-muted-foreground">{{ t('dispatching.bon.subtitle') }}</p>
      <p v-if="tourFilter" class="text-sm mt-1">
        {{ t('dispatching.bon.filteredBy', { tour: tourFilter }) }}
        <RouterLink to="/dispatching/bons" class="text-primary hover:underline">
          {{ t('dispatching.bon.clearFilter') }}
        </RouterLink>
      </p>
      <div class="mt-3">
        <button
          v-if="!creating"
          type="button"
          class="cursor-pointer rounded border border-border bg-card px-3 py-1.5 text-sm hover:bg-accent"
          @click="startCreate"
        >
          {{ t('dispatching.bon.createPickup') }}
        </button>
        <div v-else class="rounded border border-border bg-card p-3 space-y-2">
          <p class="text-sm font-medium">{{ t('dispatching.bon.createPickup') }}</p>
          <p class="text-xs text-muted-foreground">{{ t('dispatching.bon.createHelp') }}</p>
          <p v-if="!candidates.length" class="text-sm text-muted-foreground">{{ t('dispatching.bon.noCandidate') }}</p>
          <div v-else class="grid gap-3 sm:grid-cols-[1fr_10rem_auto] items-end">
            <label class="text-xs">{{ t('dispatching.bon.order') }}
              <select v-model="pickRequestNo" class="w-full rounded border border-input bg-background px-2 py-1.5 text-sm" @change="onPick">
                <option value="" disabled></option>
                <option v-for="item in candidates" :key="item.requestNo" :value="item.requestNo">
                  {{ item.requestNo }} · {{ item.recipient }} · {{ item.productName }} · {{ formatNumber(item.quantity) }} L · {{ t(`dispatching.order.mode.${item.mode}`) }}
                </option>
              </select>
            </label>
            <label class="text-xs">{{ t('dispatching.bon.quantityToPick') }}
              <input v-model.number="pickQuantity" type="number" min="1" class="w-full rounded border border-input bg-background px-2 py-1.5 text-sm" />
            </label>
            <button
              type="button"
              class="cursor-pointer rounded border border-border bg-card px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-50"
              :disabled="createBusy || !pickRequestNo || !(pickQuantity > 0)"
              @click="createPickup"
            >
              {{ t('dispatching.bon.generate') }}
            </button>
          </div>
          <button type="button" class="cursor-pointer text-xs text-primary hover:underline" @click="creating = false">
            {{ t('dispatching.bon.back') }}
          </button>
        </div>
      </div>
    </header>
    <FormAlerts :error="error" @clear:error="error = null" />

    <div class="flex text-sm border-b border-border" role="tablist">
      <button
        v-for="item in TABS"
        :key="item"
        type="button"
        role="tab"
        :aria-selected="tab === item"
        class="cursor-pointer px-4 py-2 border-b-2 transition"
        :class="
          tab === item
            ? 'border-primary text-primary font-medium'
            : 'border-transparent text-muted-foreground hover:text-card-foreground'
        "
        @click="tab = item"
      >
        {{ t(`dispatching.bon.tab.${item}`) }} ({{ countOf(item) }})
      </button>
    </div>

    <p v-if="loading" class="text-sm text-muted-foreground">{{ t('common.loading') }}</p>
    <p v-else-if="!shown.length" class="text-sm text-muted-foreground">
      {{ t('dispatching.bon.empty') }}
    </p>

    <ul v-else class="bg-card border border-border rounded divide-y divide-border">
      <li v-for="bon in shown" :key="bon.no">
        <button
          type="button"
          class="cursor-pointer w-full text-left p-3 hover:bg-accent flex flex-wrap items-center gap-x-4 gap-y-1"
          :aria-expanded="openNo === bon.no"
          @click="toggle(bon.no)"
        >
          <component :is="openNo === bon.no ? ChevronDown : ChevronRight" class="w-4 h-4" />
          <span class="text-sm font-medium text-primary">{{ bon.no }}</span>
          <StatusPill :label="t(`dispatching.bon.status.${bon.status}`)" :tone="TONES[bon.status]" />
          <span class="text-sm">
            {{ bon.plate }}<template v-if="bon.trailerPlate"> · {{ bon.trailerPlate }}</template>
          </span>
          <span class="text-xs text-muted-foreground">
            {{ bon.driverName || t('dispatching.bon.noDriver') }} · {{ bon.depotName }} ·
            {{ bon.tourNo || t('dispatching.bon.noTour') }}
          </span>
          <span class="text-xs text-muted-foreground ml-auto">
            {{ bon.products }} · {{ formatNumber(bon.litres) }} L
            <template v-if="bon.plannedDeparture">
              · {{ formatDateTime(bon.plannedDeparture) }}
            </template>
          </span>
        </button>
        <div v-if="openNo === bon.no" class="p-3 border-t border-border bg-background">
          <p v-if="bon.documentRef && bon.kind === 'tour'" class="text-xs text-muted-foreground mb-2">
            {{ t('dispatching.bon.bsl', { ref: bon.documentRef }) }}
          </p>
          <UnitaryBonPanel v-if="bon.kind === 'unitary'" :bon="bon" @changed="load" />
          <TransportOrderPickupPanel
            v-else
            :order-no="bon.no"
            :order-status="bon.orderStatus"
            @changed="load"
          />
        </div>
      </li>
    </ul>
  </div>
</template>
