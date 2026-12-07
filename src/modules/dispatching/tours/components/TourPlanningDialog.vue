<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ClipboardList,
  Eraser,
  Minus,
  Plus,
  Printer,
  Save,
  Sparkles,
  Truck,
  User,
  X
} from '@lucide/vue'
import { apiErrorMessage } from '@/core/api/apiError'
import { formatNumber } from '@/utils/format'
import truckUrl from '@/assets/truck-box.webp'
import { tourService } from '../services/tourService'
import TourIssues from './TourIssues.vue'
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
 * Initialiser, Proposition auto, Sauvegarder (the main button; « Dispatcher » is a separate action of the card) and
 * Imprimer. « Valider » is not here (meeting of 6 December): the tour is validated from its own
 * card. Changes are verified as they are made and kept only by « Sauvegarder ».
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
 * « Sauvegarder ». « Initialiser » then clears it and the planner loads by hand. */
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
    console.error(cause)
    error.value = apiErrorMessage(cause, t('dispatching.tour.saveError'))
    return false
  } finally {
    busy.value = false
  }
}

/* Choosing the product of a compartment fills it with its capacity, or with what is left to
 * load of the order line when that is less (the compartment is then flagged as not full). */
function choose(vehicleNo: string, compartmentNo: number, volumeL: number | null, key: string) {
  const line = lines.value.find((item) => lineKey(item) === key)
  const held = entriesOf(vehicleNo, compartmentNo)
  // Two orders of the same customer for the same product may share a compartment (meeting of
  // 6 December): the second one completes what is left of it instead of replacing the first.
  const combine = !!line && combinable(held, line, volumeL)
  const others = plan.value.filter((entry) => combine || !held.includes(entry))
  const next = [...others]
  if (line) {
    const left = line.quantity - placedOf(line, combine ? [] : held)
    const room = volumeL === null ? left : volumeL - (combine ? usedOf(held) : 0)
    const quantity = Math.max(0, Math.min(room, left))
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

const usedOf = (held: PlanEntry[]) => held.reduce((sum, entry) => sum + entry.quantity, 0)
function combinable(held: PlanEntry[], line: TourRequestLineApi, volumeL: number | null): boolean {
  if (!held.length || volumeL === null || usedOf(held) >= volumeL) return false
  if (held.some((entry) => lineKey(entry) === lineKey(line))) return false
  const first = lines.value.find((item) => lineKey(item) === lineKey(held[0]!))
  return !!first && first.recipientName === line.recipientName && first.productNo === line.productNo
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
/* Guide (Planification d'une tournée, d): double-click the cell of a compartment to change its product. */
function openChoices(vehicle: TourVehicleApi, compartment: TourCompartmentApi) {
  if (!props.editable || frozen.value || busy.value || blocked(vehicle, compartment)) return
  picking.value = slotKey(vehicle, compartment)
}

/* Drag and drop (meeting of 6 December): an order of the left list is dragged onto a compartment
 * of a truck. It follows the same rules as the click: a greyed compartment refuses the drop, and an
 * order larger than the compartment asks for the « Répartition partielle » confirmation. */
const dragging = ref<string | null>(null)
const over = ref<string | null>(null)
const canDrag = computed(() => props.editable && !frozen.value && !busy.value)
function onDragStart(event: DragEvent, key: string) {
  if (!canDrag.value) {
    event.preventDefault()
    return
  }
  event.dataTransfer?.setData('text/plain', key)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
  dragging.value = key
  picking.value = null
  // The compartments that cannot take the order grey out as soon as it is lifted.
  setTimeout(() => {
    if (dragging.value === key) selected.value = key
  }, 0)
}
function onDragEnd() {
  dragging.value = null
  over.value = null
  selected.value = null
}
function onDragOver(event: DragEvent, vehicle: TourVehicleApi, compartment: TourCompartmentApi) {
  if (!dragging.value || blocked(vehicle, compartment)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  over.value = slotKey(vehicle, compartment)
}
function onDrop(event: DragEvent, vehicle: TourVehicleApi, compartment: TourCompartmentApi) {
  const key = event.dataTransfer?.getData('text/plain') || dragging.value
  const refused = blocked(vehicle, compartment)
  const allowed = canDrag.value
  onDragEnd()
  if (!key || refused || !allowed) return
  event.preventDefault()
  pick(vehicle, compartment, key)
}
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
  const combine = !!line && combinable(held, line, compartment.volumeL)
  const left = line ? line.quantity - placedOf(line, combine ? [] : held) : 0
  const room = (compartment.volumeL ?? 0) - (combine ? usedOf(held) : 0)
  if (line && compartment.volumeL !== null && left > room) {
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
/* The reference design writes the litre as a bare "L". */
const unitLabel = (unit: string) => (/^litres?$/i.test(unit) ? 'L' : unit)
const toneClass = { ok: 'bg-[#dcfce7]', warn: 'bg-[#fee2e2]', idle: 'bg-white' } as const
/* Meeting of 7 December: the compartment that breaks a rule turns red; TourIssues says why. */
const faulty = (vehicle: TourVehicleApi, compartment: TourCompartmentApi) =>
  current.value.issues.some(
    (issue) =>
      issue.code === 'compartmentRule' &&
      issue.compartmentNo === compartment.no &&
      issue.plate === (vehicle.trailerPlate || vehicle.plate)
  )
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
const frozen = computed(
  () => current.value.status === 'validated' || current.value.status === 'confirmed'
)
const ribbon =
  'cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded border border-border text-card-foreground hover:bg-accent transition disabled:opacity-50 disabled:cursor-not-allowed'
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50"
      @click="!busy && emit('close')"
    >
      <div
        class="bg-card rounded-lg shadow-lg p-6 w-full mx-4 max-w-[1240px] max-h-[calc(100vh-4rem)] flex flex-col"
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

        <!-- The ribbon of the document: Initialiser, Proposition auto, Sauvegarder (main), Imprimer. -->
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
              :class="[
                ribbon,
                'bg-primary text-primary-foreground border-primary hover:opacity-90 hover:bg-primary'
              ]"
              :disabled="busy || !plan.length"
              data-testid="plan-save"
              @click="save"
            >
              <Save class="w-4 h-4" /> {{ t('dispatching.tour.save') }}
            </button>
          </template>
          <!-- « Imprimer... »: off while the tour is being entered. Once validated it leads back to
               the card of the tour, where Imprimer BEs, Imprimer BLs and Imprimer le programme are
               (GU Logistique Livraison, Impression des bons d'enlèvement et de livraison). -->
          <button
            type="button"
            :class="ribbon"
            :disabled="!frozen"
            :title="!frozen ? t('dispatching.print.notValidated') : undefined"
            data-testid="plan-print"
            @click="emit('close')"
          >
            <Printer class="w-4 h-4" /> {{ t('dispatching.tour.print') }}
          </button>
          <span v-if="dirty" class="text-xs text-muted-foreground ml-auto">
            {{ t('dispatching.tour.unsaved') }}
          </span>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto -mx-1 px-1">
          <div class="space-y-3">
            <FormAlerts :error="error" @clear:error="error = null" />
            <TourIssues :checks="current.checks" />
            <div class="grid items-stretch gap-[22px] lg:grid-cols-[347px_minmax(0,1fr)]">
              <!-- Left panel of the reference design: orders waiting for delivery. -->
              <section
                class="relative min-h-[26rem] rounded-sm bg-[#d9eeee]"
                data-testid="plan-pending"
              >
                <div class="absolute inset-0 flex flex-col">
                  <h3 class="flex items-center gap-2 border-b border-[#478c8c]/60 px-3 py-2.5">
                    <ClipboardList class="h-4 w-4 shrink-0 text-[#273142]" />
                    <span class="min-w-0 flex-1">
                      <span
                        class="block truncate text-[12px] font-medium leading-tight text-[#273142]"
                      >
                        {{ t('dispatching.tour.pendingTitle') }}
                      </span>
                      <span
                        class="block truncate text-[9px] font-normal leading-tight text-[#697a87]"
                      >
                        {{ t('dispatching.tour.leftToLoad', { volume: formatNumber(leftTotal) }) }}
                      </span>
                    </span>
                    <span
                      class="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-[#176b6b] px-1 text-[8px] font-medium text-white"
                      >{{ pending.length }}</span
                    >
                  </h3>
                  <p v-if="!pending.length" class="px-3 py-3 text-sm text-success">
                    {{ t('dispatching.tour.allLoaded') }}
                  </p>
                  <ul
                    v-else
                    class="plan-scroll min-h-0 flex-1 space-y-[6px] overflow-y-auto px-[6px] py-2"
                  >
                    <li
                      v-for="item in pending"
                      :key="lineKey(item.line)"
                      class="flex min-h-[53px] items-center justify-between gap-2 rounded-[3px] px-3 py-1.5 shadow-[0_0_0_1px_rgba(71,140,140,0.12)]"
                      :draggable="canDrag"
                      @dragstart="onDragStart($event, lineKey(item.line))"
                      @dragend="onDragEnd"
                      :class="[
                        selected === lineKey(item.line) ? 'bg-[#d7dfea]' : 'bg-white',
                        canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                      ]"
                      :data-testid="`plan-order-${lineKey(item.line)}`"
                      @click="select(lineKey(item.line))"
                    >
                      <span class="min-w-0">
                        <span class="block truncate text-[11px] leading-tight text-[#2e3648]">
                          <span class="text-[#3b8083]">{{ item.line.requestNo }}</span> &bull;
                          {{ item.line.recipientName }}
                        </span>
                        <span
                          class="mt-1.5 block truncate text-[10px] leading-tight text-[#636f81]"
                        >
                          {{ item.line.productName
                          }}<template v-if="needsPump(item.line)">
                            &bull; {{ t('dispatching.tour.pumpRequired') }}</template
                          >
                        </span>
                      </span>
                      <span class="shrink-0 text-right tabular-nums">
                        <span class="block text-[11px] leading-tight text-[#2e3648]"
                          >{{ formatNumber(item.line.quantity) }}
                          {{ unitLabel(item.line.unit) }}</span
                        >
                        <span class="mt-1.5 block text-[10px] leading-tight text-[#747f8f]">
                          {{ t('dispatching.tour.left', { volume: formatNumber(item.left) }) }}
                        </span>
                      </span>
                    </li>
                  </ul>
                </div>
              </section>

              <!-- Trucks: the picture edge to edge, a coloured band over the box holding the header
                   and one card per compartment, the wheels left visible underneath. -->
              <section class="min-w-0 space-y-[22px]">
                <p v-if="!current.vehicles.length" class="text-sm text-muted-foreground">
                  {{ t('dispatching.tour.noVehicle') }}
                </p>
                <article
                  v-for="vehicle in current.vehicles"
                  :key="vehicle.vehicleNo"
                  class="relative w-full select-none overflow-hidden bg-white"
                  style="aspect-ratio: 1378 / 621"
                  :data-testid="`plan-truck-${vehicle.vehicleNo}`"
                >
                  <img
                    :src="truckUrl"
                    alt=""
                    class="block max-w-none"
                    style="width: 104.5%; margin-top: -5.2%"
                    draggable="false"
                  />
                  <div
                    class="absolute flex flex-col overflow-hidden"
                    :class="toneClass[tone(vehicle)]"
                    style="left: 0.9%; right: 1.3%; top: 2.9%; height: 61%; padding: 1.3% 1.7% 0 3%"
                  >
                    <h3 class="flex items-center gap-2 text-[11px] leading-none text-[#36434e]">
                      <Truck class="h-3.5 w-3.5 shrink-0" />
                      <span class="font-medium">
                        {{ vehicle.plate
                        }}<template v-if="vehicle.trailerPlate">
                          &bull; {{ vehicle.trailerPlate }}</template
                        >
                      </span>
                      <span v-if="vehicle.capacityL" class="text-[8px] text-[#839a9b]"
                        >{{ formatNumber(vehicle.capacityL) }} L</span
                      >
                      <User class="ml-1 h-3.5 w-3.5 shrink-0" />
                      <span>{{ vehicle.driverName || t('dispatching.tour.noDriver') }}</span>
                    </h3>
                    <div class="mt-[2.1%] grid grid-cols-4 gap-[1%]">
                      <div
                        v-for="compartment in vehicle.compartments"
                        :key="compartment.no"
                        class="relative flex aspect-[2.04/1] min-h-[4.4rem] flex-col justify-between overflow-visible rounded-[3px] px-[7px] pb-2.5 pt-[6px] text-[11px] leading-tight shadow-[0_0_0_1px_rgba(0,0,0,0.04)]"
                        :class="[
                          blocked(vehicle, compartment)
                            ? 'bg-[#d7dfea] cursor-not-allowed'
                            : faulty(vehicle, compartment)
                              ? 'bg-[#fee2e2] ring-1 ring-destructive'
                              : 'bg-white',
                          over === slotKey(vehicle, compartment) ? 'ring-2 ring-primary' : ''
                        ]"
                        :data-testid="`plan-slot-${vehicle.vehicleNo}-${compartment.no}`"
                        @dblclick="openChoices(vehicle, compartment)"
                        @dragover="onDragOver($event, vehicle, compartment)"
                        @dragleave="over = null"
                        @drop="onDrop($event, vehicle, compartment)"
                      >
                        <!-- Product on top, the order (link) and the customer under it, the minus
                             icon empties the compartment (meeting of 7 December). -->
                        <span
                          v-if="heldLine(vehicle, compartment)"
                          class="flex items-start justify-between gap-1"
                        >
                          <span
                            class="truncate text-[#686c79]"
                            :title="`${heldLine(vehicle, compartment)?.productName} · C${compartment.no}`"
                          >
                            {{ heldLine(vehicle, compartment)?.productName }}
                          </span>
                          <button
                            v-if="editable && !frozen"
                            type="button"
                            class="shrink-0 rounded p-0.5 text-[#7c8592] hover:bg-accent hover:text-primary"
                            :disabled="busy"
                            :title="t('dispatching.tour.emptyAction')"
                            :aria-label="t('dispatching.tour.emptyAction')"
                            :data-testid="`plan-empty-${vehicle.vehicleNo}-${compartment.no}`"
                            @click="pick(vehicle, compartment, '')"
                          >
                            <Minus class="h-3 w-3" />
                          </button>
                        </span>
                        <span v-else class="text-[#777b86]">C{{ compartment.no }}</span>
                        <span
                          v-if="heldLine(vehicle, compartment)"
                          class="truncate text-[8px] text-[#8f98a4]"
                          :title="`C${compartment.no} · ${heldLine(vehicle, compartment)?.requestNo} · ${heldLine(vehicle, compartment)?.recipientName}`"
                        >
                          <span class="text-[#7aaaaa]">{{
                            heldLine(vehicle, compartment)?.requestNo
                          }}</span>
                          &bull; {{ heldLine(vehicle, compartment)?.recipientName }}
                        </span>
                        <button
                          v-if="
                            !heldLine(vehicle, compartment) ||
                            (selected &&
                              editable &&
                              !frozen &&
                              !blocked(vehicle, compartment) &&
                              compartment.volumeL !== null &&
                              compartment.usedL < compartment.volumeL)
                          "
                          type="button"
                          class="mx-auto inline-flex h-4 w-4 items-center justify-center rounded-full border border-[#7c8592]/70 text-[#7c8592] hover:bg-accent disabled:opacity-40"
                          :disabled="!editable || frozen || busy || blocked(vehicle, compartment)"
                          :title="t('dispatching.tour.emptyLabel')"
                          :aria-label="t('dispatching.tour.product')"
                          :data-testid="`plan-add-${vehicle.vehicleNo}-${compartment.no}`"
                          @click="add(vehicle, compartment)"
                        >
                          <Plus class="h-2.5 w-2.5" />
                        </button>
                        <span class="flex justify-end tabular-nums">
                          <span
                            class="text-[8px]"
                            :class="
                              compartment.volumeL !== null &&
                              compartment.usedL > 0 &&
                              compartment.usedL < compartment.volumeL
                                ? 'text-destructive'
                                : 'text-[#858993]'
                            "
                          >
                            <span class="text-[10px] font-medium"
                              >{{ formatNumber(compartment.usedL) }} L</span
                            >
                            <span class="text-[#b3b9c2]">
                              /{{
                                compartment.volumeL !== null
                                  ? `${formatNumber(compartment.volumeL)} L`
                                  : t('dispatching.tour.noCapacity')
                              }}
                            </span>
                          </span>
                        </span>
                        <span
                          class="absolute inset-x-[4px] bottom-[4px] h-[3px] overflow-hidden rounded bg-[#d7dfea]"
                        >
                          <span
                            class="block h-full"
                            :class="
                              compartment.volumeL !== null &&
                              compartment.usedL < compartment.volumeL
                                ? 'bg-[#bd3132]'
                                : 'bg-[#15803d]'
                            "
                            :style="{ width: `${percent(compartment)}%` }"
                          />
                        </span>
                        <ul
                          v-if="picking === slotKey(vehicle, compartment)"
                          class="absolute left-0 top-full z-20 mt-0.5 w-56 rounded border border-border bg-card py-1 shadow-md"
                          :data-testid="`plan-choices-${vehicle.vehicleNo}-${compartment.no}`"
                        >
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
          </div>
        </div>
      </div>
    </div>
  </Teleport>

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
</template>

<style scoped>
.plan-scroll {
  scrollbar-width: thin;
  scrollbar-color: #478c8c transparent;
}
</style>
