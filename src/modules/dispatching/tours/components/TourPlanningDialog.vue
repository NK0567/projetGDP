<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Eraser, PackageCheck, Plus, Printer, Save, Sparkles, Truck, X } from '@lucide/vue'
import { apiErrorMessage } from '@/core/api/apiError'
import { formatNumber } from '@/utils/format'
import truckUrl from '@/assets/truck-box.webp'
import PrintRequestDialog from '../../print/components/PrintRequestDialog.vue'
import { tourService } from '../services/tourService'
import type {
  PlanEntry,
  TourApi,
  TourCompartmentApi,
  TourRequestLineApi,
  TourVehicleApi
} from '../types/tour.types'

/**
 * The planning window of a tour: the orders still to load on the left, the trucks with their
 * compartments on the right. A compartment always holds its full capacity, so only the product
 * loaded can be chosen; the quantity follows from it. Its ribbon is the one of the document:
 * Initialiser, Proposition auto, Sauvegarder (the tour becomes dispatched), Valider (after a
 * confirmation, the tour becomes validated and frozen) and Imprimer. Changes are verified as they
 * are made and kept only by « Sauvegarder » or « Valider ».
 */
const props = defineProps<{ open: boolean; tour: TourApi; editable: boolean }>()
const emit = defineEmits<{ close: []; changed: [tour: TourApi] }>()

const { t } = useI18n()
const current = ref<TourApi>(props.tour)
const plan = ref<PlanEntry[]>([])
const busy = ref(false)
const error = ref<string | null>(null)

function load(tour: TourApi) {
  current.value = tour
  plan.value = tour.plan.map((entry) => ({ ...entry }))
}
/* On opening, an editable tour without a saved plan gets the automatic proposal by default
 * (GU Logistique Livraison, Planification d'une tournée, d). It is a trial: it is kept only by
 * « Sauvegarder » or « Valider ». « Initialiser » then clears it and the planner loads by hand. */
watch(
  () => [props.open, props.tour] as const,
  ([open, tour]) => {
    if (!open) return
    load(tour)
    dirty.value = false
    const unplanned = !tour.plan.length
    const frozenTour = tour.status === 'validated' || tour.status === 'confirmed'
    if (
      props.editable &&
      !frozenTour &&
      unplanned &&
      tour.vehicles.length &&
      tour.requestLines.length
    ) {
      void propose()
    }
  },
  { immediate: true }
)

const lineKey = (entry: { requestNo: string; requestLineNo: number }) =>
  `${entry.requestNo}#${entry.requestLineNo}`
const lines = computed(() => current.value.requestLines)
const placedOf = (line: TourRequestLineApi, except?: PlanEntry[]) =>
  plan.value
    .filter((entry) => lineKey(entry) === lineKey(line) && !except?.includes(entry))
    .reduce((sum, entry) => sum + entry.quantity, 0)
const pending = computed(() =>
  lines.value
    .map((line) => ({ line, left: line.quantity - placedOf(line) }))
    .filter((item) => item.left > 0)
)
const entriesOf = (vehicleNo: string, compartmentNo: number) =>
  plan.value.filter(
    (entry) => entry.vehicleNo === vehicleNo && entry.compartmentNo === compartmentNo
  )
const labelOf = (line: TourRequestLineApi) =>
  `${line.requestNo} · ${line.recipientName} · ${line.productName}`

/* The lines a compartment can take: the one it holds, then those with volume left to load. */
function choicesFor(vehicleNo: string, compartmentNo: number) {
  const held = entriesOf(vehicleNo, compartmentNo)
  return lines.value.filter(
    (line) =>
      held.some((entry) => lineKey(entry) === lineKey(line)) || line.quantity - placedOf(line) > 0
  )
}

const dirty = ref(false)
/* Trial: the window shows the result and its checks, nothing is kept yet. */
async function run(step: () => Promise<TourApi>, keep = false) {
  busy.value = true
  error.value = null
  try {
    const tour = await step()
    load(tour)
    if (keep) {
      dirty.value = false
      emit('changed', tour)
    } else dirty.value = true
    return true
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('dispatching.tour.saveError'))
    return false
  } finally {
    busy.value = false
  }
}

/* Choosing the product of a compartment fills it with its capacity, or with what is left to
 * load of the order line when that is less (the compartment is then flagged as not full). */
function choose(vehicleNo: string, compartmentNo: number, volumeL: number | null, key: string) {
  const held = entriesOf(vehicleNo, compartmentNo)
  const others = plan.value.filter((entry) => !held.includes(entry))
  const next = [...others]
  const line = lines.value.find((item) => lineKey(item) === key)
  if (line) {
    const left = line.quantity - placedOf(line, held)
    const quantity = Math.max(0, volumeL === null ? left : Math.min(volumeL, left))
    next.push({
      vehicleNo,
      compartmentNo,
      requestNo: line.requestNo,
      requestLineNo: line.requestLineNo,
      quantity
    })
  }
  plan.value = next
  return run(() => tourService.savePlan(current.value.no, next, true))
}

/* The product of a compartment is picked from a small list opened by its « + » button. An order
 * larger than the compartment only gets the capacity of it: the rest keeps waiting, after a
 * « Répartition partielle » confirmation (Figma, modal d'alerte). */
/* Meetings: an order is selected on the left; the compartments that cannot take it (already
 * loaded with another client's order or another product, or full) are greyed. */
const selected = ref<string | null>(null)
const selectedLine = computed(() => lines.value.find((line) => lineKey(line) === selected.value))
function blocked(vehicle: TourVehicleApi, compartment: TourCompartmentApi): boolean {
  const line = selectedLine.value
  if (!line) return false
  if (compartment.volumeL !== null && compartment.usedL >= compartment.volumeL) return true
  const held = heldLine(vehicle, compartment)
  return !!held && (held.recipientName !== line.recipientName || held.productNo !== line.productNo)
}
function select(key: string) {
  if (props.editable && !frozen.value) selected.value = selected.value === key ? null : key
}
function add(vehicle: TourVehicleApi, compartment: TourCompartmentApi) {
  if (blocked(vehicle, compartment)) return
  const key = slotKey(vehicle, compartment)
  if (selected.value) {
    const line = selected.value
    selected.value = null
    pick(vehicle, compartment, line)
  } else picking.value = picking.value === key ? null : key
}
const picking = ref<string | null>(null)
const partial = ref<{
  vehicleNo: string
  compartmentNo: number
  volumeL: number | null
  key: string
} | null>(null)
const slotKey = (vehicle: TourVehicleApi, compartment: TourCompartmentApi) =>
  `${vehicle.vehicleNo}#${compartment.no}`
function pick(vehicle: TourVehicleApi, compartment: TourCompartmentApi, key: string) {
  picking.value = null
  const line = lines.value.find((item) => lineKey(item) === key)
  const held = entriesOf(vehicle.vehicleNo, compartment.no)
  const left = line ? line.quantity - placedOf(line, held) : 0
  if (line && compartment.volumeL !== null && left > compartment.volumeL) {
    partial.value = {
      vehicleNo: vehicle.vehicleNo,
      compartmentNo: compartment.no,
      volumeL: compartment.volumeL,
      key
    }
    return
  }
  void choose(vehicle.vehicleNo, compartment.no, compartment.volumeL, key)
}
function confirmPartial() {
  const ask = partial.value
  partial.value = null
  if (ask) void choose(ask.vehicleNo, ask.compartmentNo, ask.volumeL, ask.key)
}
const heldLine = (vehicle: TourVehicleApi, compartment: TourCompartmentApi) => {
  const first = entriesOf(vehicle.vehicleNo, compartment.no)[0]
  return first ? lines.value.find((line) => lineKey(line) === lineKey(first)) : undefined
}
/* Green when what is loaded fills its compartments, red when a loaded compartment is not full. */
const tone = (vehicle: TourVehicleApi): 'ok' | 'warn' | 'idle' => {
  const used = vehicle.compartments.filter((compartment) => compartment.usedL > 0)
  if (!used.length) return 'idle'
  return used.some(
    (compartment) => compartment.volumeL !== null && compartment.usedL < compartment.volumeL
  )
    ? 'warn'
    : 'ok'
}
const toneClass = { ok: 'bg-emerald-100', warn: 'bg-rose-100', idle: 'bg-muted/60' } as const
const percent = (compartment: TourCompartmentApi) =>
  compartment.volumeL
    ? Math.min(100, Math.round((compartment.usedL / compartment.volumeL) * 100))
    : 0
const needsPump = (line: TourRequestLineApi) =>
  !!current.value.pumpRequestNos?.includes(line.requestNo)
const leftTotal = computed(() => pending.value.reduce((sum, item) => sum + item.left, 0))

const propose = () => run(() => tourService.propose(current.value.no, true))
const reset = () => run(() => tourService.savePlan(current.value.no, [], true))
const save = async () => {
  if (await run(() => tourService.savePlan(current.value.no, plan.value), true)) emit('close')
}
const asking = ref(false)
const validate = async () => {
  asking.value = false
  if (!(await run(() => tourService.savePlan(current.value.no, plan.value), true))) return
  if (await run(() => tourService.validate(current.value.no), true)) emit('close')
}
const printMenu = ref(false)
const printing = ref<'be' | 'bl' | null>(null)
function openPrint(kind: 'be' | 'bl') {
  printMenu.value = false
  printing.value = kind
}
const frozen = computed(
  () => current.value.status === 'validated' || current.value.status === 'confirmed'
)
/* What the trucks cannot take stays waiting (partial delivery): only the other checks block. */
const NON_BLOCKING = ['allPlaced', 'capacity']
const allOk = computed(() =>
  current.value.checks
    .filter((check) => !NON_BLOCKING.includes(check.code))
    .every((check) => check.ok)
)
const canValidate = computed(
  () => props.editable && !frozen.value && !!plan.value.length && allOk.value && !busy.value
)
const ribbon =
  'cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded border border-border text-card-foreground hover:bg-accent transition disabled:opacity-50 disabled:cursor-not-allowed'
const hint = computed(() =>
  frozen.value ? t('dispatching.tour.frozen') : t('dispatching.tour.validateHint')
)
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50"
      @click="!busy && emit('close')"
    >
      <div
        class="bg-card rounded-lg shadow-lg p-6 w-full mx-4 max-w-6xl max-h-[calc(100vh-4rem)] flex flex-col"
        data-testid="tour-planning"
        @click.stop
      >
        <div class="flex items-center justify-between mb-3 shrink-0">
          <h3 class="text-lg font-semibold text-card-foreground">
            {{ t('dispatching.tour.planning') }} · {{ current.no }}
          </h3>
          <button
            type="button"
            class="p-1 text-muted-foreground hover:text-card-foreground rounded transition"
            :aria-label="t('common.close')"
            :disabled="busy"
            @click="emit('close')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- The ribbon of the document: Initialiser, Proposition auto, Sauvegarder, Valider, Imprimer. -->
        <div class="flex flex-wrap items-center gap-2 pb-3 mb-3 border-b border-border shrink-0">
          <template v-if="editable && !frozen">
            <button
              type="button"
              :class="ribbon"
              :disabled="busy || !plan.length"
              data-testid="plan-reset"
              @click="reset"
            >
              <Eraser class="w-4 h-4" /> {{ t('dispatching.tour.reset') }}
            </button>
            <button
              type="button"
              :class="ribbon"
              :disabled="busy || !current.vehicles.length"
              data-testid="plan-propose"
              @click="propose"
            >
              <Sparkles class="w-4 h-4 text-primary" /> {{ t('dispatching.tour.autoProposal') }}
            </button>
            <button
              type="button"
              :class="ribbon"
              :disabled="busy || !plan.length"
              data-testid="plan-save"
              @click="save"
            >
              <Save class="w-4 h-4" /> {{ t('dispatching.tour.save') }}
            </button>
            <button
              type="button"
              :class="[
                ribbon,
                'bg-primary text-primary-foreground border-primary hover:opacity-90 hover:bg-primary'
              ]"
              :disabled="!canValidate"
              :title="!canValidate ? hint : undefined"
              data-testid="plan-validate"
              @click="asking = true"
            >
              <PackageCheck class="w-4 h-4" /> {{ t('dispatching.tour.validate') }}
            </button>
          </template>
          <!-- « Imprimer... »: off while the tour is being entered, then the two paper documents. -->
          <div class="relative">
            <button
              type="button"
              :class="ribbon"
              :disabled="!frozen"
              :title="!frozen ? t('dispatching.print.notValidated') : undefined"
              data-testid="plan-print"
              @click="printMenu = !printMenu"
            >
              <Printer class="w-4 h-4" /> {{ t('dispatching.tour.print') }}
            </button>
            <div
              v-if="printMenu && frozen"
              class="absolute left-0 top-full mt-1 z-10 min-w-56 rounded border border-border bg-card shadow-md py-1"
            >
              <button
                type="button"
                class="cursor-pointer block w-full text-left px-3 py-1.5 text-sm hover:bg-accent"
                data-testid="plan-print-be"
                @click="openPrint('be')"
              >
                {{ t('dispatching.print.dialog.be') }}
              </button>
              <button
                type="button"
                class="cursor-pointer block w-full text-left px-3 py-1.5 text-sm hover:bg-accent"
                data-testid="plan-print-bl"
                @click="openPrint('bl')"
              >
                {{ t('dispatching.print.dialog.bl') }}
              </button>
            </div>
          </div>
          <span v-if="dirty" class="text-xs text-muted-foreground ml-auto">
            {{ t('dispatching.tour.unsaved') }}
          </span>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto -mx-1 px-1">
          <div class="space-y-3">
            <FormAlerts :error="error" @clear:error="error = null" />
            <p class="text-sm text-muted-foreground">{{ t('dispatching.tour.planningHelp') }}</p>
            <div class="grid gap-3 lg:grid-cols-[20rem_1fr]">
              <section
                class="rounded-lg bg-primary/10 self-start p-2 max-h-[34rem] overflow-y-auto"
                data-testid="plan-pending"
              >
                <h3 class="px-2 py-1.5 text-sm font-semibold">
                  {{ t('dispatching.tour.pending') }}
                  <span
                    class="ml-1 inline-flex min-w-5 justify-center rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground"
                    >{{ pending.length }}</span
                  >
                  <span class="block text-xs font-normal text-muted-foreground">
                    {{ t('dispatching.tour.leftToLoad', { volume: formatNumber(leftTotal) }) }}
                  </span>
                </h3>
                <p v-if="!pending.length" class="px-2 py-2 text-sm text-success">
                  {{ t('dispatching.tour.allLoaded') }}
                </p>
                <ul v-else class="space-y-1.5">
                  <li
                    v-for="item in pending"
                    :key="lineKey(item.line)"
                    class="rounded border bg-card px-3 py-2 text-sm flex items-start justify-between gap-2 cursor-pointer"
                    :class="
                      selected === lineKey(item.line)
                        ? 'border-primary bg-primary/10'
                        : 'border-border'
                    "
                    :data-testid="`plan-order-${lineKey(item.line)}`"
                    @click="select(lineKey(item.line))"
                  >
                    <span class="min-w-0">
                      <span class="block font-medium truncate">
                        <span class="text-primary">{{ item.line.requestNo }}</span> ·
                        {{ item.line.recipientName }}
                      </span>
                      <span class="block text-xs text-muted-foreground truncate">
                        {{ item.line.productName
                        }}<template v-if="needsPump(item.line)">
                          · {{ t('dispatching.tour.pumpRequired') }}</template
                        >
                      </span>
                    </span>
                    <span class="text-right text-xs tabular-nums shrink-0">
                      <span class="block"
                        >{{ formatNumber(item.line.quantity) }} {{ item.line.unit }}</span
                      >
                      <span class="block text-muted-foreground">
                        {{ t('dispatching.tour.left', { volume: formatNumber(item.left) }) }}
                      </span>
                    </span>
                  </li>
                </ul>
              </section>

              <section class="space-y-3 min-w-0">
                <p v-if="!current.vehicles.length" class="text-sm text-muted-foreground">
                  {{ t('dispatching.tour.noVehicle') }}
                </p>
                <article
                  v-for="vehicle in current.vehicles"
                  :key="vehicle.vehicleNo"
                  class="rounded-lg overflow-hidden border border-border"
                  :class="toneClass[tone(vehicle)]"
                  :data-testid="`plan-truck-${vehicle.vehicleNo}`"
                >
                  <h3 class="px-3 py-2 text-xs flex items-center gap-2">
                    <Truck class="w-4 h-4 text-muted-foreground" />
                    <span class="font-semibold text-sm">
                      {{ vehicle.plate
                      }}<template v-if="vehicle.trailerPlate">
                        · {{ vehicle.trailerPlate }}</template
                      >
                    </span>
                    <span v-if="vehicle.capacityL" class="text-muted-foreground"
                      >{{ formatNumber(vehicle.capacityL) }} L</span
                    >
                    <span class="text-muted-foreground"
                      >· {{ vehicle.driverName || t('dispatching.tour.noDriver') }}</span
                    >
                  </h3>
                  <div class="relative">
                    <img
                      :src="truckUrl"
                      alt=""
                      class="block w-full select-none mix-blend-multiply"
                      draggable="false"
                    />
                    <div
                      class="absolute grid grid-cols-4 gap-1.5 overflow-y-auto content-start"
                      style="left: 1.5%; right: 5.5%; top: 10%; bottom: 43%"
                    >
                      <div
                        v-for="compartment in vehicle.compartments"
                        :key="compartment.no"
                        class="relative rounded border border-border px-2 py-1.5 text-[11px] min-h-[4.2rem] flex flex-col justify-between"
                        :class="
                          blocked(vehicle, compartment)
                            ? 'bg-slate-300/80 opacity-70 cursor-not-allowed'
                            : 'bg-card'
                        "
                        :data-testid="`plan-slot-${vehicle.vehicleNo}-${compartment.no}`"
                      >
                        <span class="flex items-center justify-between gap-1">
                          <span class="font-medium">C{{ compartment.no }}</span>
                          <span
                            v-if="heldLine(vehicle, compartment)"
                            class="truncate text-muted-foreground"
                          >
                            {{ heldLine(vehicle, compartment)?.productName }}
                          </span>
                        </span>
                        <span
                          v-if="heldLine(vehicle, compartment)"
                          class="truncate text-[10px] text-muted-foreground"
                        >
                          {{ heldLine(vehicle, compartment)?.requestNo }} ·
                          {{ heldLine(vehicle, compartment)?.recipientName }}
                        </span>
                        <button
                          v-else
                          type="button"
                          class="mx-auto my-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-accent disabled:opacity-40"
                          :disabled="!editable || frozen || busy || blocked(vehicle, compartment)"
                          :aria-label="t('dispatching.tour.product')"
                          :data-testid="`plan-add-${vehicle.vehicleNo}-${compartment.no}`"
                          @click="add(vehicle, compartment)"
                        >
                          <Plus class="w-3 h-3" />
                        </button>
                        <span class="flex items-end justify-between gap-1 tabular-nums">
                          <button
                            v-if="heldLine(vehicle, compartment) && editable && !frozen"
                            type="button"
                            class="text-[10px] text-primary hover:underline"
                            :disabled="busy"
                            @click="
                              picking =
                                picking === slotKey(vehicle, compartment)
                                  ? null
                                  : slotKey(vehicle, compartment)
                            "
                          >
                            {{ t('dispatching.tour.change') }}
                          </button>
                          <span v-else />
                          <span
                            :class="
                              compartment.volumeL !== null &&
                              compartment.usedL > 0 &&
                              compartment.usedL < compartment.volumeL
                                ? 'text-destructive'
                                : ''
                            "
                          >
                            {{ formatNumber(compartment.usedL) }} L
                            <span class="text-muted-foreground">
                              /{{
                                compartment.volumeL !== null
                                  ? `${formatNumber(compartment.volumeL)} L`
                                  : t('dispatching.tour.noCapacity')
                              }}
                            </span>
                          </span>
                        </span>
                        <span
                          class="absolute inset-x-1 bottom-0.5 h-0.5 rounded bg-border overflow-hidden"
                        >
                          <span
                            class="block h-full"
                            :class="
                              compartment.volumeL !== null &&
                              compartment.usedL < compartment.volumeL
                                ? 'bg-destructive'
                                : 'bg-primary'
                            "
                            :style="{ width: `${percent(compartment)}%` }"
                          />
                        </span>
                        <ul
                          v-if="picking === slotKey(vehicle, compartment)"
                          class="absolute left-0 top-full z-20 mt-0.5 w-56 rounded border border-border bg-card shadow-md py-1"
                          :data-testid="`plan-choices-${vehicle.vehicleNo}-${compartment.no}`"
                        >
                          <li>
                            <button
                              type="button"
                              class="block w-full px-3 py-1.5 text-left text-xs hover:bg-accent"
                              @click="pick(vehicle, compartment, '')"
                            >
                              {{ t('dispatching.tour.emptyCompartment') }}
                            </button>
                          </li>
                          <li
                            v-for="line in choicesFor(vehicle.vehicleNo, compartment.no)"
                            :key="lineKey(line)"
                          >
                            <button
                              type="button"
                              class="block w-full px-3 py-1.5 text-left text-xs hover:bg-accent"
                              :data-testid="`plan-choice-${lineKey(line)}`"
                              @click="pick(vehicle, compartment, lineKey(line))"
                            >
                              {{ labelOf(line) }}
                            </button>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </article>
              </section>
            </div>

            <section>
              <h3 class="text-sm font-semibold mb-1">{{ t('dispatching.tour.check') }}</h3>
              <ChecksPanel :checks="current.checks" options-key="tourCheck" />
            </section>
          </div>
        </div>
      </div>
    </div>
  </Teleport>

  <PrintRequestDialog
    :open="printing !== null"
    :kind="printing ?? 'be'"
    :tour-no="current.no"
    @close="printing = null"
  />

  <ConfirmDialog
    :open="partial !== null"
    :title="t('dispatching.tour.partialTitle')"
    :message="t('dispatching.tour.partialAsk')"
    confirm-first
    :confirm-label="t('dispatching.tour.partialContinue')"
    :cancel-label="t('common.cancel')"
    @confirm="confirmPartial"
    @cancel="partial = null"
  />

  <ConfirmDialog
    :open="asking"
    :title="t('dispatching.tour.validate')"
    :message="t('dispatching.tour.validateAsk')"
    confirm-first
    :confirm-label="t('common.yes')"
    :cancel-label="t('common.no')"
    :loading="busy"
    @confirm="validate"
    @cancel="asking = false"
  />
</template>
