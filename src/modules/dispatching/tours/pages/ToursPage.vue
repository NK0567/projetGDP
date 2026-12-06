<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckCheck, Plus, Printer, Save, Sparkles, Trash2 } from '@lucide/vue'
import { apiErrorMessage } from '@/core/api/apiError'
import { usePermissions } from '@/composables/usePermissions'
import { formatDate, formatNumber } from '@/utils/format'
import { tourApi, type TourHeaderInput } from '../api/tourApi'
import type { TourApi, PlanEntry, TourIssue, TourOptionsApi, TourStatus } from '../types/tour.types'

/**
 * A fuel tour: the depot, the date, the validity, the region and the fuel orders; the totals
 * against the capacity, the verification and the plan, corrected compartment by compartment and
 * saved even unfinished. Validating issues the pickup note and the delivery bons of each truck.
 */
const { t } = useI18n()
const { canInsert, canUpdate } = usePermissions('DISPATCHTOUR')

const list = ref<TourApi[]>([])
const current = ref<TourApi | null>(null)
const options = ref<TourOptionsApi | null>(null)
const header = ref<TourHeaderInput | null>(null)
const plan = ref<PlanEntry[]>([])
const error = ref<string | null>(null)
const busy = ref(false)

const buttonClass =
  'cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 text-sm text-card-foreground hover:bg-accent border border-border rounded transition disabled:opacity-60'
const inputClass = 'h-8 px-2 text-sm border border-border rounded bg-background'

type TourTab = 'active' | 'validated' | 'confirmed'
const tab = ref<TourTab>('active')
const TABS: TourTab[] = ['active', 'validated', 'confirmed']
const TAB_STATUSES: Record<TourTab, TourStatus[]> = {
  active: ['entry', 'dispatched'],
  validated: ['validated'],
  confirmed: ['confirmed']
}
const STATUS_TONE: Record<TourStatus, 'neutral' | 'warning' | 'info' | 'success'> = {
  entry: 'neutral',
  dispatched: 'warning',
  validated: 'info',
  confirmed: 'success'
}
const shownTours = computed(() =>
  list.value.filter((tour) => TAB_STATUSES[tab.value].includes(tour.status))
)
const countOf = (value: TourTab) =>
  list.value.filter((tour) => TAB_STATUSES[value].includes(tour.status)).length
const isFrozen = computed(
  () => current.value?.status === 'validated' || current.value?.status === 'confirmed'
)
const editable = computed(() => canUpdate.value && !isFrozen.value)
/* What is still to load: the volume of each order line not placed in a compartment yet. */
const pendingLines = computed(() =>
  (current.value?.requestLines ?? []).filter((line) => line.quantity - line.placed > 0)
)
const creating = computed(() => !!header.value && !current.value)

async function run<T>(step: () => Promise<T>): Promise<T | null> {
  busy.value = true
  error.value = null
  try {
    return await step()
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('dispatching.tour.saveError'))
    return null
  } finally {
    busy.value = false
  }
}

async function loadList() {
  list.value = (await run(() => tourApi.list())) ?? []
}

async function open(prep: TourApi) {
  current.value = prep
  plan.value = prep.plan.map((entry) => ({ ...entry }))
  options.value = await run(() => tourApi.options(prep.no))
  header.value = {
    description: prep.description,
    depotSiteNo: prep.depotSiteNo,
    loadingDate: prep.loadingDate,
    validUntil: prep.validUntil,
    region: prep.region,
    requestNos: [...prep.requestNos],
    vehicles: prep.vehicles.map((vehicle) => ({
      vehicleNo: vehicle.vehicleNo,
      trailerNo: vehicle.trailerNo,
      driverNo: vehicle.driverNo,
      routeTemplateNo: vehicle.routeTemplateNo ?? null,
      departureTime: vehicle.departureTime ?? '06:00'
    }))
  }
}

async function startNew() {
  current.value = null
  plan.value = []
  options.value = await run(() => tourApi.options())
  header.value = {
    description: '',
    depotSiteNo: options.value?.depots[0]?.no ?? '',
    loadingDate: new Date().toISOString().slice(0, 10),
    validUntil: null,
    region: '',
    requestNos: [],
    vehicles: []
  }
}

function applied(prep: TourApi | null) {
  if (!prep) return
  current.value = prep
  plan.value = prep.plan.map((entry) => ({ ...entry }))
  void loadList()
}

async function saveHeader() {
  const body = header.value
  if (!body) return
  const prep = await run(() =>
    current.value
      ? tourApi.update(current.value.no, body)
      : tourApi.create(body)
  )
  if (prep) {
    applied(prep)
    await open(prep)
  }
}

const propose = async () =>
  current.value && applied(await run(() => tourApi.propose(current.value!.no)))
const savePlan = async () =>
  current.value &&
  applied(await run(() => tourApi.savePlan(current.value!.no, plan.value)))

const shownRequests = computed(() =>
  (options.value?.requests ?? []).filter(
    (request) =>
      !header.value?.region ||
      request.region === header.value.region ||
      header.value.requestNos.includes(request.no)
  )
)
function toggleRequest(no: string) {
  if (!header.value) return
  const nos = header.value.requestNos
  header.value.requestNos = nos.includes(no) ? nos.filter((item) => item !== no) : [...nos, no]
}
const tractors = computed(() => (options.value?.vehicles ?? []).filter((v) => v.motorized))
const trailers = computed(() =>
  (options.value?.vehicles ?? []).filter((v) => v.carriesGoods && !v.motorized)
)
/* Choosing a vehicle brings the trailer coupled to it and the driver assigned to it. */
function chooseVehicle(vehicle: {
  vehicleNo: string
  trailerNo: string | null
  driverNo: string | null
}) {
  const chosen = options.value?.vehicles.find((item) => item.no === vehicle.vehicleNo)
  if (!chosen) return
  vehicle.trailerNo = chosen.coupledTrailerNo
  vehicle.driverNo = chosen.assignedDriverNo
}
const addVehicle = () =>
  header.value?.vehicles.push({
    vehicleNo: '',
    trailerNo: null,
    driverNo: null,
    routeTemplateNo: null,
    departureTime: '06:00'
  })
/* Validating makes one planned transport order per vehicle (TRS01-US23). */
const validate = async () =>
  current.value && applied(await run(() => tourApi.validate(current.value!.no)))
const bonsLink = (tourNo: string) => ({ path: '/dispatching/bons', query: { tour: tourNo } })
const printTour = () => window.print()

const lineLabel = (requestNo: string, requestLineNo: number) => {
  const line = current.value?.requestLines.find(
    (item) => item.requestNo === requestNo && item.requestLineNo === requestLineNo
  )
  return line
    ? `${line.requestNo} · ${line.recipientName} · ${line.productName} (${line.unit})`
    : requestNo
}
const lineKey = (entry: { requestNo: string; requestLineNo: number }) =>
  `${entry.requestNo}#${entry.requestLineNo}`
const entriesOf = (vehicleNo: string, compartmentNo: number) =>
  plan.value.filter(
    (entry) => entry.vehicleNo === vehicleNo && entry.compartmentNo === compartmentNo
  )
function addEntry(vehicleNo: string, compartmentNo: number) {
  const first = current.value?.requestLines[0]
  if (!first) return
  plan.value.push({
    vehicleNo,
    compartmentNo,
    requestNo: first.requestNo,
    requestLineNo: first.requestLineNo,
    quantity: 0
  })
}
function setLine(entry: PlanEntry, key: string) {
  const [requestNo, lineNo] = key.split('#')
  entry.requestNo = requestNo ?? ''
  entry.requestLineNo = Number(lineNo)
}
const removeEntry = (entry: PlanEntry) => (plan.value = plan.value.filter((item) => item !== entry))

function issueText(issue: TourIssue): string {
  switch (issue.code) {
    case 'overCapacity':
      return t('dispatching.tour.issue.overCapacity', {
        quantity: formatNumber(issue.quantityL),
        capacity: formatNumber(issue.capacityL)
      })
    case 'incompatible':
      return t('dispatching.tour.issue.incompatible', issue)
    case 'compartmentRule':
      return t('dispatching.tour.issue.fullFill', issue)
    case 'equipmentMissing':
      return t(`dispatching.tour.issue.equipment.${issue.equipment}`, issue)
    case 'unplaced':
      return t('dispatching.tour.issue.unplaced', {
        ...issue,
        quantity: formatNumber(issue.quantity)
      })
  }
}
const blocking = computed(() =>
  (current.value?.issues ?? []).filter((issue) => issue.code !== 'unplaced')
)
const unplaced = computed(() =>
  (current.value?.issues ?? []).filter((issue) => issue.code === 'unplaced')
)

onMounted(loadList)
</script>

<template>
  <div class="px-2 py-4 space-y-4">
    <header class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h1 class="text-xl font-semibold text-card-foreground">
          {{ t('dispatching.tour.title') }}
        </h1>
        <p class="text-sm text-muted-foreground">{{ t('dispatching.tour.subtitle') }}</p>
      </div>
      <button
        v-if="canInsert"
        type="button"
        class="cursor-pointer inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded bg-primary text-primary-foreground hover:opacity-90 transition"
        @click="startNew"
      >
        <Plus class="w-4 h-4" /> {{ t('dispatching.tour.new') }}
      </button>
    </header>
    <FormAlerts :error="error" @clear:error="error = null" />

    <div class="grid gap-4 lg:grid-cols-[18rem_1fr]">
      <aside class="bg-card border border-border rounded divide-y divide-border self-start">
        <div class="flex text-xs" role="tablist">
          <button
            v-for="item in TABS"
            :key="item"
            type="button"
            role="tab"
            :aria-selected="tab === item"
            class="cursor-pointer flex-1 px-2 py-2 border-b-2 transition"
            :class="
              tab === item
                ? 'border-primary text-primary font-medium'
                : 'border-transparent text-muted-foreground hover:text-card-foreground'
            "
            @click="tab = item"
          >
            {{ t(`dispatching.tour.tab.${item}`) }} ({{ countOf(item) }})
          </button>
        </div>
        <p v-if="!shownTours.length" class="p-3 text-sm text-muted-foreground">
          {{
            !list.length
              ? canInsert
                ? t('dispatching.tour.emptyCreate')
                : t('dispatching.tour.empty')
              : t('dispatching.tour.emptyTab')
          }}
        </p>
        <button
          v-for="prep in shownTours"
          :key="prep.no"
          type="button"
          class="cursor-pointer w-full text-left p-3 hover:bg-accent"
          :class="current?.no === prep.no ? 'bg-primary/5' : ''"
          @click="open(prep)"
        >
          <span class="flex items-center justify-between gap-2">
            <span class="text-sm font-medium text-primary">{{ prep.no }}</span>
            <StatusPill
              :label="t(`dispatching.tour.status.${prep.status}`)"
              :tone="STATUS_TONE[prep.status]"
            />
          </span>
          <span v-if="prep.description" class="block text-sm text-card-foreground truncate">
            {{ prep.description }}
          </span>
          <span class="block text-xs text-muted-foreground">
            {{ prep.depotName }} · {{ formatDate(prep.loadingDate) }} ·
            {{ t('dispatching.tour.vehicleCount', prep.vehicles.length) }}
          </span>
        </button>
      </aside>

      <section v-if="header" class="space-y-4 min-w-0">
        <div class="bg-card border border-border rounded p-4 space-y-3">
          <h2 class="text-sm font-semibold text-card-foreground">
            {{ current ? current.no : t('dispatching.tour.new') }}
          </h2>
          <BaseFormField :label="t('dispatching.tour.description')">
            <input
              v-model="header.description"
              type="text"
              maxlength="120"
              :class="[inputClass, 'w-full']"
              :disabled="!editable"
              :placeholder="t('dispatching.tour.descriptionHint')"
            />
          </BaseFormField>
          <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <BaseFormField :label="t('dispatching.tour.depot')" required>
              <select
                v-model="header.depotSiteNo"
                :class="[inputClass, 'w-full']"
                :disabled="!editable"
              >
                <option v-for="depot in options?.depots ?? []" :key="depot.no" :value="depot.no">
                  {{ depot.name }}
                </option>
              </select>
            </BaseFormField>
            <BaseFormField :label="t('dispatching.tour.loadingDate')" required>
              <DateFormInput v-model="header.loadingDate" :disabled="!editable" />
            </BaseFormField>
            <BaseFormField :label="t('dispatching.tour.validUntil')">
              <DateFormInput v-model="header.validUntil" :disabled="!editable" />
            </BaseFormField>
            <BaseFormField :label="t('dispatching.tour.region')">
              <select v-model="header.region" :class="[inputClass, 'w-full']" :disabled="!editable">
                <option value="">{{ t('dispatching.tour.allRegions') }}</option>
                <option v-for="region in options?.regions ?? []" :key="region" :value="region">
                  {{ region }}
                </option>
              </select>
            </BaseFormField>
          </div>

          <div>
            <p class="text-sm font-medium text-card-foreground mb-1">
              {{ t('dispatching.tour.requests') }}
            </p>
            <p v-if="!shownRequests.length" class="text-sm text-muted-foreground">
              {{ t('dispatching.tour.noRequests') }}
            </p>
            <label
              v-for="request in shownRequests"
              :key="request.no"
              class="flex items-start gap-2 text-sm py-0.5"
            >
              <input
                type="checkbox"
                class="mt-1"
                :checked="header.requestNos.includes(request.no)"
                :disabled="!editable"
                @change="toggleRequest(request.no)"
              />
              <span>
                <span class="font-medium">{{ request.no }}</span> · {{ request.recipientName }} ·
                {{ request.deliveryPointName }}
                <span class="text-muted-foreground"
                  >· {{ request.summary }} · {{ formatDate(request.desiredDate) }}</span
                >
              </span>
            </label>
          </div>

          <div class="space-y-2">
            <p class="text-sm font-medium text-card-foreground">
              {{ t('dispatching.tour.vehicles') }}
            </p>
            <div
              v-for="(vehicle, index) in header.vehicles"
              :key="index"
              class="flex flex-wrap gap-2 items-center"
            >
              <select
                v-model="vehicle.vehicleNo"
                :class="inputClass"
                :disabled="!editable"
                :aria-label="t('dispatching.tour.vehicle')"
                @change="chooseVehicle(vehicle)"
              >
                <option value="" disabled>{{ t('dispatching.tour.vehicle') }}</option>
                <option v-for="item in tractors" :key="item.no" :value="item.no">
                  {{ item.plate }} · {{ item.typeName }}
                </option>
              </select>
              <select
                v-model="vehicle.trailerNo"
                :class="inputClass"
                :disabled="!editable"
                :aria-label="t('dispatching.tour.trailer')"
              >
                <option :value="null">{{ t('dispatching.tour.noTrailer') }}</option>
                <option v-for="item in trailers" :key="item.no" :value="item.no">
                  {{ item.plate }} · {{ item.typeName }}
                </option>
              </select>
              <select
                v-model="vehicle.driverNo"
                :class="inputClass"
                :disabled="!editable"
                :aria-label="t('dispatching.tour.driver')"
              >
                <option :value="null">{{ t('dispatching.tour.noDriver') }}</option>
                <option v-for="item in options?.drivers ?? []" :key="item.no" :value="item.no">
                  {{ item.name }}
                </option>
              </select>
              <select
                v-model="vehicle.routeTemplateNo"
                :class="inputClass"
                :disabled="!editable"
                :aria-label="t('dispatching.tour.route')"
              >
                <option :value="null">{{ t('dispatching.tour.noRoute') }}</option>
                <option v-for="item in options?.routes ?? []" :key="item.no" :value="item.no">
                  {{ item.name }}
                </option>
              </select>
              <input
                v-model="vehicle.departureTime"
                type="time"
                :class="[inputClass, 'w-28']"
                :disabled="!editable"
                :aria-label="t('dispatching.tour.departureTime')"
              />
              <button
                v-if="editable"
                type="button"
                class="cursor-pointer p-1.5 text-muted-foreground hover:text-destructive"
                :aria-label="t('common.delete')"
                @click="header.vehicles.splice(index, 1)"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
            <button v-if="editable" type="button" :class="buttonClass" @click="addVehicle">
              <Plus class="w-4 h-4 text-primary" /> {{ t('dispatching.tour.addVehicle') }}
            </button>
          </div>
          <div v-if="editable" class="flex gap-2">
            <button
              type="button"
              :class="buttonClass"
              :disabled="busy || !header.depotSiteNo"
              @click="saveHeader"
            >
              <Save class="w-4 h-4 text-primary" />
              {{
                creating ? t('dispatching.tour.create') : t('dispatching.tour.saveHeader')
              }}
            </button>
          </div>
        </div>

        <template v-if="current">
          <div class="grid gap-3 sm:grid-cols-3">
            <div class="bg-card border border-border rounded p-3">
              <p class="text-xs text-muted-foreground">{{ t('dispatching.tour.toDeliver') }}</p>
              <p
                v-for="total in current.totals.byUnit"
                :key="total.unit"
                class="text-lg font-semibold tabular-nums"
              >
                {{ formatNumber(total.quantity) }} {{ total.unit }}
              </p>
            </div>
            <div class="bg-card border border-border rounded p-3">
              <p class="text-xs text-muted-foreground">
                {{ t('dispatching.tour.toDeliverL') }}
              </p>
              <p class="text-lg font-semibold tabular-nums">
                {{ formatNumber(current.totals.quantityL) }} L
              </p>
            </div>
            <div class="bg-card border border-border rounded p-3">
              <p class="text-xs text-muted-foreground">{{ t('dispatching.tour.capacity') }}</p>
              <p class="text-lg font-semibold tabular-nums">
                {{ formatNumber(current.totals.capacityL) }} L
              </p>
            </div>
          </div>

          <div class="bg-card border border-border rounded p-4 space-y-1">
            <h2 class="text-sm font-semibold text-card-foreground">
              {{ t('dispatching.tour.check') }}
            </h2>
            <p v-if="isFrozen" class="text-sm text-success">
              {{ t('dispatching.tour.validatedOn', { at: formatDate(current.validatedAt) }) }}
            </p>
            <p v-else-if="!blocking.length && !unplaced.length" class="text-sm text-success">
              {{ t('dispatching.tour.possible') }}
            </p>
            <p
              v-for="(issue, index) in blocking"
              :key="`b${index}`"
              class="text-sm text-destructive"
            >
              {{ issueText(issue) }}
            </p>
            <p v-for="(issue, index) in unplaced" :key="`u${index}`" class="text-sm text-warning">
              {{ issueText(issue) }}
            </p>
          </div>

          <div class="bg-card border border-border rounded p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-sm font-semibold text-card-foreground">
                {{ t('dispatching.tour.plan') }}
              </h2>
              <div class="flex gap-2">
                <button type="button" :class="buttonClass" @click="printTour">
                  <Printer class="w-4 h-4 text-primary" /> {{ t('dispatching.tour.print') }}
                </button>
              </div>
              <div v-if="editable" class="flex gap-2">
                <button
                  type="button"
                  :class="buttonClass"
                  :disabled="busy || !current.vehicles.length"
                  @click="propose"
                >
                  <Sparkles class="w-4 h-4 text-primary" /> {{ t('dispatching.tour.propose') }}
                </button>
                <button type="button" :class="buttonClass" :disabled="busy" @click="savePlan">
                  <Save class="w-4 h-4 text-primary" /> {{ t('dispatching.tour.savePlan') }}
                </button>
                <button
                  type="button"
                  class="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 text-sm rounded bg-primary text-primary-foreground disabled:opacity-60"
                  :disabled="busy || !current.plan.length"
                  @click="validate"
                >
                  <CheckCheck class="w-4 h-4" /> {{ t('dispatching.tour.validate') }}
                </button>
              </div>
            </div>
            <p v-if="!current.vehicles.length" class="text-sm text-muted-foreground">
              {{ t('dispatching.tour.noVehicle') }}
            </p>
            <p v-if="isFrozen" class="text-xs text-muted-foreground">
              {{ current.status === 'confirmed' ? t('dispatching.tour.confirmedHint') + ' ' : '' }}
              {{ t('dispatching.tour.frozen') }}
            </p>
            <div class="grid gap-3 xl:grid-cols-[18rem_1fr]">
            <div class="rounded border border-border self-start">
              <p class="px-3 py-2 border-b border-border text-sm font-medium" :title="t('dispatching.tour.pendingHelp')">
                {{ t('dispatching.tour.pending') }}
              </p>
              <p v-if="!pendingLines.length" class="px-3 py-2 text-sm text-success">
                {{ t('dispatching.tour.allLoaded') }}
              </p>
              <ul v-else class="divide-y divide-border">
                <li v-for="line in pendingLines" :key="lineKey(line)" class="px-3 py-2 text-sm">
                  <span class="block font-medium">{{ line.requestNo }} · {{ line.recipientName }}</span>
                  <span class="block text-xs text-muted-foreground">
                    {{ line.productName }} · {{ formatNumber(line.quantity - line.placed) }} {{ line.unit }}
                  </span>
                </li>
              </ul>
            </div>
            <div class="space-y-3 min-w-0">
            <div
              v-for="vehicle in current.vehicles"
              :key="vehicle.vehicleNo"
              class="rounded border border-border"
            >
              <p class="px-3 py-2 border-b border-border text-sm font-medium">
                <RouterLink
                  v-if="vehicle.orderNo"
                  :to="bonsLink(current.no)"
                  class="float-right text-xs font-normal text-primary hover:underline"
                >
                  {{ t('dispatching.tour.orderMade', { no: vehicle.orderNo }) }}
                </RouterLink>
                {{ vehicle.plate
                }}<template v-if="vehicle.trailerPlate"> · {{ vehicle.trailerPlate }}</template>
                <span class="text-xs font-normal text-muted-foreground">
                  · {{ vehicle.driverName || t('dispatching.tour.noDriver') }}
                  <template v-if="vehicle.capacityL">
                    · {{ formatNumber(vehicle.capacityL) }} L</template
                  >
                </span>
              </p>
              <div
                v-for="compartment in vehicle.compartments"
                :key="compartment.no"
                class="px-3 py-2 border-b border-border last:border-b-0 space-y-1"
              >
                <p class="text-xs text-muted-foreground">
                  {{ t('planning.pickup.compartmentNo', { no: compartment.no }) }}
                  <template v-if="compartment.volumeL !== null">
                    · {{ formatNumber(compartment.usedL) }} /
                    {{ formatNumber(compartment.volumeL) }} L
                  </template>
                  <template v-if="compartment.families.length">
                    · {{ compartment.families.join(', ') }}</template
                  >
                  · {{ t(`dispatching.tour.content.${compartment.content}`) }}
                  <template v-if="compartment.fullFill">
                    · {{ t('dispatching.tour.fullFill') }}</template
                  >
                </p>
                <div
                  v-for="(entry, index) in entriesOf(vehicle.vehicleNo, compartment.no)"
                  :key="index"
                  class="flex flex-wrap items-center gap-2"
                >
                  <select
                    :value="lineKey(entry)"
                    :class="[inputClass, 'min-w-64 flex-1']"
                    :disabled="!editable"
                    :aria-label="t('dispatching.tour.line')"
                    @change="setLine(entry, ($event.target as HTMLSelectElement).value)"
                  >
                    <option
                      v-for="line in current.requestLines"
                      :key="lineKey(line)"
                      :value="lineKey(line)"
                    >
                      {{ lineLabel(line.requestNo, line.requestLineNo) }}
                    </option>
                  </select>
                  <input
                    v-model.number="entry.quantity"
                    type="number"
                    min="0"
                    :class="[inputClass, 'w-32 text-right']"
                    :disabled="!editable"
                    :aria-label="t('dispatching.tour.quantity')"
                  />
                  <button
                    v-if="editable"
                    type="button"
                    class="cursor-pointer p-1.5 text-muted-foreground hover:text-destructive"
                    :aria-label="t('common.delete')"
                    @click="removeEntry(entry)"
                  >
                    <Trash2 class="w-4 h-4" />
                  </button>
                </div>
                <button
                  v-if="editable && current.requestLines.length"
                  type="button"
                  class="cursor-pointer text-xs text-primary hover:underline"
                  @click="addEntry(vehicle.vehicleNo, compartment.no)"
                >
                  + {{ t('dispatching.tour.addEntry') }}
                </button>
              </div>
            </div>
            </div>
            </div>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>
