<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ClipboardList,
  Eraser,
  Minus,
  PackageCheck,
  Plus,
  Save,
  Sparkles,
  Truck,
  Undo2,
  User
} from '@lucide/vue'
import { apiErrorMessage } from '@/core/api/apiError'
import { formatNumber } from '@/utils/format'
import truckUrl from '@/assets/truck-tank-cab.webp'
import { tourService } from '../services/tourService'
import CardModalShell from '@/components/shared/CardModalShell.vue'
import TourIssues from './TourIssues.vue'
import TourStatusPill from './TourStatusPill.vue'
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
const props = defineProps<{
  open: boolean
  tour: TourApi
  editable: boolean
  /** A dispatched tour opens read only, with « Rouvrir » and « Valider » (meeting of 14 December). */
  canReview?: boolean
  canValidate?: boolean
  sidebarItems?: { no: string }[]
}>()
const emit = defineEmits<{
  close: []
  changed: [tour: TourApi]
  select: [no: string]
  review: []
  validate: []
}>()

const { t } = useI18n()
const current = ref<TourApi>(props.tour)
const plan = ref<PlanEntry[]>([])
const busy = ref(false)

// Size of the trucks: the smaller they are, the more of them fit side by side (S: 3, M: 2, XL: 1).
type TruckSize = 'S' | 'M' | 'XL'
const sizes: { key: TruckSize; columns: string }[] = [
  { key: 'S', columns: 'grid-cols-3' },
  { key: 'M', columns: 'grid-cols-2' },
  { key: 'XL', columns: 'grid-cols-1' }
]
const truckSize = ref<TruckSize>('XL')
const small = computed(() => truckSize.value !== 'XL')
function setSize(size: TruckSize) {
  truckSize.value = size
}
const sizeColumns = computed(
  () => sizes.find((x) => x.key === truckSize.value)?.columns ?? 'grid-cols-1'
)
// What a compartment card shows according to the size: the smaller the truck, the fewer the lines,
// always the most important ones (product, loaded volume), centred and never overlapping.
const density = computed(() => {
  if (truckSize.value === 'S')
    return {
      head: 'text-[clamp(8px,1.03cqw,16px)]',
      icon: 'h-[8px] w-[8px]',
      main: 'text-[clamp(8.5px,1.06cqw,16px)]',
      small: 'text-[clamp(7.5px,0.77cqw,12px)]',
      volume: 'text-[clamp(8.5px,0.95cqw,14px)]',
      pad: 'px-[2px] pb-[5px] pt-[2px]',
      button: 'h-[10px] w-[10px]',
      full: false
    }
  if (truckSize.value === 'M')
    return {
      head: 'text-[clamp(10px,1.07cqw,16px)]',
      icon: 'h-3 w-3',
      main: 'text-[clamp(10px,1.06cqw,16px)]',
      small: 'text-[clamp(8.5px,0.77cqw,12px)]',
      volume: 'text-[clamp(10px,0.95cqw,14px)]',
      pad: 'px-[4px] pb-[7px] pt-[3px]',
      button: 'h-4 w-4',
      full: true
    }
  return {
    head: 'text-[clamp(11px,1.07cqw,16px)]',
    icon: 'h-[1.26cqw] min-h-3 w-[1.26cqw] min-w-3',
    main: 'text-[clamp(11px,1.06cqw,16px)]',
    small: 'text-[clamp(9px,0.77cqw,12px)]',
    volume: 'text-[clamp(11px,0.95cqw,14px)]',
    pad: 'px-[7px] pb-2.5 pt-[6px]',
    button: 'h-[1.66cqw] min-h-4 w-[1.66cqw] min-w-4',
    full: true
  }
})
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
/* Meeting of 10 December: an order never leaves the list. Those still to load (wholly or in part) stay
 * on top; those that are fully loaded go last, greyed. */
const listed = computed(() => {
  const items = lines.value.map((line) => ({ line, left: line.quantity - placedOf(line) }))
  return [...items.filter((item) => item.left > 0), ...items.filter((item) => item.left <= 0)]
})
const entriesOf = (vehicleNo: string, compartmentNo: number) =>
  plan.value.filter(
    (entry) => entry.vehicleNo === vehicleNo && entry.compartmentNo === compartmentNo
  )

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
/* The list of a compartment closes with Escape or a click outside of it. */
function closeChoices(event: Event) {
  if (picking.value === null) return
  if (event instanceof KeyboardEvent) {
    if (event.key === 'Escape') picking.value = null
    return
  }
  const target = event.target as HTMLElement | null
  if (!target?.closest('[data-testid^="plan-choices-"], [data-testid^="plan-slot-"]')) {
    picking.value = null
  }
}
onMounted(() => {
  document.addEventListener('keydown', closeChoices)
  document.addEventListener('mousedown', closeChoices)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', closeChoices)
  document.removeEventListener('mousedown', closeChoices)
})
/* The whole content of a compartment, for the hover of a small card. */
function slotTitle(vehicle: TourVehicleApi, compartment: TourCompartmentApi): string {
  const held = heldLine(vehicle, compartment)
  const volume = `${formatNumber(compartment.usedL)} L${
    compartment.volumeL !== null ? ` / ${formatNumber(compartment.volumeL)} L` : ''
  }`
  return held
    ? `C${compartment.no} · ${held.productName} · ${held.requestNo} · ${held.recipientName} · ${volume}`
    : `C${compartment.no} · ${volume}`
}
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
const ribbon =
  'cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded border border-border text-card-foreground hover:bg-accent transition disabled:opacity-50 disabled:cursor-not-allowed'
const toneClass = { ok: 'bg-[#dcfce7]', warn: 'bg-[#fee2e2]', idle: 'bg-[#f8fafc]' } as const
/* Meeting of 7 December: the compartment that breaks a rule turns red; TourIssues says why. */
const faulty = (vehicle: TourVehicleApi, compartment: TourCompartmentApi) =>
  current.value.issues.some(
    (issue) =>
      issue.code === 'compartmentRule' &&
      issue.compartmentNo === compartment.no &&
      issue.plate === (vehicle.trailerPlate || vehicle.plate)
  )
/* Each fault is shown above the truck it concerns (meeting of 7 December). */
const FAULT_CODES = ['compartmentRule', 'equipmentMissing']
const faultsOf = (vehicle: TourVehicleApi) =>
  current.value.issues
    .filter(
      (issue) =>
        FAULT_CODES.includes(issue.code) &&
        'plate' in issue &&
        issue.plate === (vehicle.trailerPlate || vehicle.plate) &&
        issue.detail
    )
    .map((issue) => issue.detail as string)
/* The faults of all the trucks, gathered in one block above them (meeting of 10 December). */
const allFaults = computed(() => [
  ...new Set(current.value.vehicles.flatMap((vehicle) => faultsOf(vehicle)))
])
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
</script>

<template>
  <CardModalShell
    v-if="open"
    :page-title="`${current.no} · ${current.description}`"
    :page-number="current.no"
    :banner-label="t('dispatching.tour.planning')"
    :is-loading="false"
    :error-msg="null"
    :has-data="true"
    :is-edit-mode="false"
    :is-saving="busy"
    :save-error="null"
    :save-success="false"
    :sidebar-items="sidebarItems ?? [{ no: current.no }]"
    :current-no="current.no"
    :has-prev="false"
    :has-next="false"
    :show-edit="false"
    :show-title-new-button="false"
    :has-unsaved-changes="dirty"
    :can-save="false"
    data-testid="tour-planning"
    @close="emit('close')"
    @select-sidebar="emit('select', $event)"
  >
    <template #title-badges>
      <TourStatusPill :status="current.status" />
    </template>
    <template #action-buttons>
      <!-- The ribbon sits in the action bar of the card, like the buttons of any other card. -->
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
      <template v-else-if="current.status === 'dispatched' && canReview">
        <button
          type="button"
          :class="ribbon"
          :disabled="busy"
          data-testid="plan-review"
          @click="emit('review')"
        >
          <Undo2 class="w-4 h-4" /> {{ t('dispatching.tour.review') }}
        </button>
        <button
          type="button"
          :class="[
            ribbon,
            'bg-primary text-primary-foreground border-primary hover:opacity-90 hover:bg-primary'
          ]"
          :disabled="busy || !canValidate"
          :title="!canValidate ? t('dispatching.tour.validateHint') : undefined"
          data-testid="plan-validate"
          @click="emit('validate')"
        >
          <PackageCheck class="w-4 h-4" /> {{ t('dispatching.tour.validate') }}
        </button>
      </template>
    </template>
    <template #form>
      <div class="flex min-h-0 flex-1 flex-col gap-2">
        <FormAlerts :error="error" @clear:error="error = null" />
        <!-- Two independent columns: each one scrolls on its own. -->
        <div
          class="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-0 lg:grid-cols-[minmax(300px,29%)_minmax(0,1fr)]"
        >
          <!-- Left panel of the reference design: orders waiting for delivery. -->
          <section
            class="min-h-0 overflow-hidden border-r border-[#cbd5e1] px-[7px] [container-type:inline-size]"
            data-testid="plan-pending"
          >
            <div class="flex h-full min-h-0 flex-col">
              <h3
                class="flex shrink-0 items-center gap-2 box-border h-[47px] border-b-2 border-[#cbd5e1] px-2"
              >
                <ClipboardList class="h-4 w-4 shrink-0 text-[#273142]" />
                <span class="min-w-0 flex-1">
                  <span
                    class="block truncate text-[clamp(11px,3.5cqw,17px)] font-medium leading-tight text-[#273142]"
                  >
                    {{ t('dispatching.tour.pendingTitle') }}
                  </span>
                  <span
                    class="block truncate text-[clamp(9px,2.6cqw,13px)] font-normal leading-tight text-[#697a87]"
                  >
                    {{ t('dispatching.tour.leftToLoad', { volume: formatNumber(leftTotal) }) }}
                  </span>
                </span>
                <span
                  class="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-[#176b6b] px-1 text-[8px] font-medium text-white"
                  >{{ String(pending.length).padStart(2, '0') }}</span
                >
              </h3>
              <div
                class="mt-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[3px] bg-[#cbd5e1]"
              >
                <p v-if="!pending.length" class="px-3 py-3 text-sm text-muted-foreground">
                  {{ t('dispatching.tour.allLoaded') }}
                </p>
                <ul
                  v-if="listed.length"
                  class="plan-scroll min-h-0 flex-1 space-y-[6px] overflow-y-auto px-[6px] py-2"
                >
                  <li
                    v-for="item in listed"
                    :key="lineKey(item.line)"
                    class="flex min-h-[53px] items-center justify-between gap-2 rounded-[3px] px-3 py-1.5 shadow-[0_0_0_1px_rgba(71,140,140,0.12)]"
                    :draggable="canDrag && item.left > 0"
                    @dragstart="onDragStart($event, lineKey(item.line))"
                    @dragend="onDragEnd"
                    :class="[
                      item.left > 0 && item.left < item.line.quantity
                        ? 'ring-1 ring-[#B45309]'
                        : '',
                      item.left <= 0
                        ? 'bg-[#f1f3f5] opacity-60 cursor-default'
                        : [
                            selected === lineKey(item.line) ? 'bg-[#d7dfea]' : 'bg-white',
                            canDrag ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                          ]
                    ]"
                    :data-testid="`plan-order-${lineKey(item.line)}`"
                    :data-loaded="item.left <= 0 ? 'true' : undefined"
                    @click="item.left > 0 && select(lineKey(item.line))"
                  >
                    <span class="min-w-0">
                      <span
                        class="block truncate text-[clamp(10px,3.2cqw,15px)] leading-tight text-[#2e3648]"
                      >
                        <span class="text-[#3b8083]">{{ item.line.requestNo }}</span> &bull;
                        {{ item.line.recipientName }}
                      </span>
                      <span
                        class="mt-1.5 block truncate text-[clamp(9px,2.9cqw,14px)] leading-tight text-[#636f81]"
                      >
                        {{ item.line.productName
                        }}<template v-if="needsPump(item.line)">
                          &bull; {{ t('dispatching.tour.pumpRequired') }}</template
                        >
                      </span>
                    </span>
                    <span class="shrink-0 text-right tabular-nums">
                      <span
                        class="block text-[clamp(10px,3.2cqw,15px)] leading-tight text-[#2e3648]"
                        >{{ formatNumber(item.line.quantity) }}
                        {{ unitLabel(item.line.unit) }}</span
                      >
                      <span
                        v-if="item.left > 0"
                        class="mt-1.5 block text-[clamp(9px,2.9cqw,14px)] leading-tight"
                        :class="
                          item.left < item.line.quantity ? 'text-[#B45309]' : 'text-[#747f8f]'
                        "
                        :data-testid="
                          item.left < item.line.quantity
                            ? `plan-left-${lineKey(item.line)}`
                            : undefined
                        "
                      >
                        {{
                          t(
                            item.left < item.line.quantity
                              ? 'dispatching.tour.left'
                              : 'dispatching.tour.toLoad',
                            {
                              volume: formatNumber(item.left)
                            }
                          )
                        }}
                      </span>
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          <!-- Trucks: the picture edge to edge, a coloured band over the box holding the header
                   and one card per compartment, the wheels left visible underneath. -->
          <section class="flex min-h-0 min-w-0 flex-col pl-2">
            <!-- The band of the trucks: title and number of trucks on the left, the sizes on the right. -->
            <div
              class="box-border flex h-[47px] shrink-0 items-center justify-between gap-3 border-b-2 border-[#cbd5e1]"
              data-testid="plan-trucks-band"
            >
              <h3 class="flex min-w-0 items-center gap-2">
                <Truck class="h-4 w-4 shrink-0 text-[#273142]" />
                <span class="truncate text-sm font-medium text-[#273142]">
                  {{ t('dispatching.tour.trucksTitle') }}
                </span>
                <span
                  class="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-[#176b6b] px-1 text-[8px] font-medium text-white"
                  data-testid="plan-trucks-count"
                >
                  {{ String(current.vehicles.length).padStart(2, '0') }}
                </span>
              </h3>
              <div
                class="flex shrink-0 items-center gap-1.5"
                role="group"
                :aria-label="t('dispatching.tour.truckSize')"
                data-testid="plan-size"
              >
                <button
                  v-for="size in sizes"
                  :key="size.key"
                  type="button"
                  class="inline-flex h-5 w-6 cursor-pointer items-center justify-center rounded-[3px] border text-[10px] font-medium transition"
                  :class="
                    truckSize === size.key
                      ? 'border-[#176b6b] bg-[#176b6b] text-white'
                      : 'border-[#cbd5e1] bg-white text-[#697a87] hover:bg-accent'
                  "
                  :aria-pressed="truckSize === size.key"
                  :title="t('dispatching.tour.truckSize')"
                  :data-testid="`plan-size-${size.key}`"
                  @click="setSize(size.key)"
                >
                  {{ size.key }}
                </button>
              </div>
            </div>
            <div class="min-h-0 flex-1 overflow-y-auto pr-1 pt-2">
              <TourIssues
                v-if="allFaults.length"
                :messages="allFaults"
                class="mb-2"
                data-testid="plan-faults"
              />
              <p v-if="!current.vehicles.length" class="text-sm text-muted-foreground">
                {{ t('dispatching.tour.noVehicle') }}
              </p>
              <div class="grid items-start gap-x-3 gap-y-[22px]" :class="sizeColumns">
                <div
                  v-for="vehicle in current.vehicles"
                  :key="vehicle.vehicleNo"
                  class="min-w-0 space-y-1.5"
                >
                  <!-- The whole truck, cab included. The green frame keeps its former size and layout over
                   the box: a reference block (same proportions as before) is laid over the box of the
                   picture so that the frame and its compartment cards are unchanged. -->
                  <article
                    class="relative w-full select-none bg-white"
                    :class="picking?.startsWith(`${vehicle.vehicleNo}#`) ? 'z-30' : ''"
                    style="aspect-ratio: 1948 / 714"
                    :data-testid="`plan-truck-${vehicle.vehicleNo}`"
                  >
                    <img
                      :src="truckUrl"
                      alt=""
                      class="absolute inset-0 block h-full w-full max-w-none"
                      draggable="false"
                    />
                    <!-- The tractor in front, the tank behind. The coloured frame follows the barrel of the tank, as in the Figma design. -->
                    <div
                      class="absolute [container-type:inline-size]"
                      style="left: 24.6%; top: 13.6%; width: 72.2%; height: 39%"
                    >
                      <div
                        class="flex h-full flex-col"
                        :class="toneClass[tone(vehicle)]"
                        style="border-radius: 6cqw; padding: 1.3cqw 3.6cqw 1.3cqw 3.6cqw"
                      >
                        <h3
                          class="flex min-w-0 items-center gap-1.5 whitespace-nowrap leading-none text-[#2e3648]"
                          :class="density.head"
                        >
                          <Truck class="shrink-0" :class="density.icon" />
                          <span class="shrink-0 font-semibold">
                            {{ vehicle.plate
                            }}<template v-if="vehicle.trailerPlate">
                              &bull; {{ vehicle.trailerPlate }}</template
                            >
                          </span>
                          <span
                            v-if="vehicle.capacityL && density.full"
                            class="shrink-0 text-[0.75em] text-[#7b8794]"
                            >{{ formatNumber(vehicle.capacityL) }} L</span
                          >
                          <User class="ml-1 shrink-0" :class="density.icon" />
                          <span class="min-w-0 truncate font-medium">{{
                            vehicle.driverName || t('dispatching.tour.noDriver')
                          }}</span>
                        </h3>
                        <div class="mt-[0.9cqw] grid grid-cols-4 gap-[1cqw]">
                          <div
                            v-for="compartment in vehicle.compartments"
                            :key="compartment.no"
                            class="relative flex aspect-[1.95/1] flex-col items-center justify-center gap-[1px] overflow-visible rounded-[3.6cqw] text-center leading-tight shadow-[0_0_0_1px_rgba(0,0,0,0.04)]"
                            :class="[
                              density.pad,
                              density.main,

                              truckSize === 'XL' ? 'min-h-[4.4rem]' : 'min-h-0',
                              blocked(vehicle, compartment)
                                ? 'bg-[#d7dfea] cursor-not-allowed'
                                : faulty(vehicle, compartment)
                                  ? 'bg-[#fee2e2] ring-1 ring-destructive'
                                  : 'bg-white',
                              over === slotKey(vehicle, compartment) ? 'ring-2 ring-primary' : ''
                            ]"
                            :data-testid="`plan-slot-${vehicle.vehicleNo}-${compartment.no}`"
                            :title="small ? slotTitle(vehicle, compartment) : undefined"
                            @dblclick="openChoices(vehicle, compartment)"
                            @dragover="onDragOver($event, vehicle, compartment)"
                            @dragleave="over = null"
                            @drop="onDrop($event, vehicle, compartment)"
                          >
                            <!-- Small trucks: only the product and the loaded volume (the capacity for an empty
                             compartment). Everything else is in the hover and in the pop-up. -->
                            <template v-if="small">
                              <template v-if="heldLine(vehicle, compartment)">
                                <span
                                  class="max-w-full truncate px-2.5 font-medium text-[#2e3648]"
                                  >{{ heldLine(vehicle, compartment)?.productName }}</span
                                >
                                <span
                                  class="max-w-full truncate font-semibold tabular-nums"
                                  :class="[
                                    density.volume,
                                    compartment.volumeL !== null &&
                                    compartment.usedL < compartment.volumeL
                                      ? 'text-destructive'
                                      : 'text-[#2e3648]'
                                  ]"
                                  >{{ formatNumber(compartment.usedL) }} L</span
                                >
                                <button
                                  v-if="editable && !frozen"
                                  type="button"
                                  class="absolute right-[8%] top-[8%] inline-flex shrink-0 items-center justify-center rounded-full border border-[#7c8592]/70 text-[#7c8592] hover:bg-accent disabled:opacity-40"
                                  :class="density.button"
                                  :disabled="busy"
                                  :title="t('dispatching.tour.emptyAction')"
                                  :aria-label="t('dispatching.tour.emptyAction')"
                                  :data-testid="`plan-empty-${vehicle.vehicleNo}-${compartment.no}`"
                                  @click="pick(vehicle, compartment, '')"
                                >
                                  <Minus class="h-[55%] w-[55%]" />
                                </button>
                              </template>
                              <template v-else>
                                <span class="font-medium text-[#4a5160]"
                                  >C{{ compartment.no }}</span
                                >
                                <button
                                  type="button"
                                  class="inline-flex items-center justify-center rounded-full border border-[#7c8592]/70 text-[#7c8592] hover:bg-accent disabled:opacity-40"
                                  :class="density.button"
                                  :disabled="
                                    !editable || frozen || busy || blocked(vehicle, compartment)
                                  "
                                  :title="t('dispatching.tour.emptyLabel')"
                                  :aria-label="t('dispatching.tour.product')"
                                  :data-testid="`plan-add-${vehicle.vehicleNo}-${compartment.no}`"
                                  @click="add(vehicle, compartment)"
                                >
                                  <Plus class="h-[55%] w-[55%]" />
                                </button>
                                <span
                                  v-if="truckSize === 'M' && compartment.volumeL !== null"
                                  class="max-w-full truncate tabular-nums text-[#98a2b0]"
                                  :class="density.volume"
                                  >{{ formatNumber(compartment.volumeL) }} L</span
                                >
                              </template>
                            </template>
                            <template v-else>
                              <!-- Centred content. Product, then the order and the customer, then the loaded
                             volume; a small truck keeps the product and the volume only. The minus icon
                             empties the compartment (meeting of 7 December). -->
                              <template v-if="heldLine(vehicle, compartment)">
                                <span
                                  class="max-w-full truncate font-medium text-[#2e3648]"
                                  :class="density.full ? 'px-4' : ''"
                                  :title="`${heldLine(vehicle, compartment)?.productName} · C${compartment.no}`"
                                >
                                  {{ heldLine(vehicle, compartment)?.productName }}
                                </span>
                                <button
                                  v-if="editable && !frozen && density.full"
                                  type="button"
                                  class="absolute right-[8%] top-[8%] inline-flex shrink-0 items-center justify-center rounded-full border border-[#7c8592]/70 text-[#7c8592] hover:bg-accent disabled:opacity-40"
                                  :class="density.button"
                                  :disabled="busy"
                                  :title="t('dispatching.tour.emptyAction')"
                                  :aria-label="t('dispatching.tour.emptyAction')"
                                  :data-testid="`plan-empty-${vehicle.vehicleNo}-${compartment.no}`"
                                  @click="pick(vehicle, compartment, '')"
                                >
                                  <Minus class="h-[55%] w-[55%]" />
                                </button>
                                <span
                                  v-if="density.full"
                                  class="max-w-full truncate text-[#6b7585]"
                                  :class="density.small"
                                  :title="`C${compartment.no} · ${heldLine(vehicle, compartment)?.requestNo} · ${heldLine(vehicle, compartment)?.recipientName}`"
                                >
                                  <span class="font-medium text-[#1f7a52]">{{
                                    heldLine(vehicle, compartment)?.requestNo
                                  }}</span>
                                  &middot; {{ heldLine(vehicle, compartment)?.recipientName }}
                                </span>
                              </template>
                              <span v-else class="font-medium text-[#4a5160]"
                                >C{{ compartment.no }}</span
                              >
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
                                class="inline-flex items-center justify-center rounded-full border border-[#7c8592]/70 text-[#7c8592] hover:bg-accent disabled:opacity-40"
                                :class="density.button"
                                :disabled="
                                  !editable || frozen || busy || blocked(vehicle, compartment)
                                "
                                :title="t('dispatching.tour.emptyLabel')"
                                :aria-label="t('dispatching.tour.product')"
                                :data-testid="`plan-add-${vehicle.vehicleNo}-${compartment.no}`"
                                @click="add(vehicle, compartment)"
                              >
                                <Plus class="h-[55%] w-[55%]" />
                              </button>
                              <span
                                v-if="heldLine(vehicle, compartment) || density.full"
                                class="max-w-full truncate tabular-nums"
                                :class="[
                                  density.volume,
                                  compartment.volumeL !== null &&
                                  compartment.usedL > 0 &&
                                  compartment.usedL < compartment.volumeL
                                    ? 'text-destructive'
                                    : 'text-[#2e3648]'
                                ]"
                              >
                                <span class="font-semibold"
                                  >{{ formatNumber(compartment.usedL) }} L</span
                                >
                                <span v-if="density.full" class="text-[#98a2b0]">
                                  /{{
                                    compartment.volumeL !== null
                                      ? `${formatNumber(compartment.volumeL)} L`
                                      : t('dispatching.tour.noCapacity')
                                  }}
                                </span>
                              </span>
                            </template>
                            <span
                              class="absolute inset-x-[10%] bottom-[4%] overflow-hidden rounded bg-[#d7dfea]"
                              :class="
                                truckSize === 'S'
                                  ? 'h-px'
                                  : truckSize === 'M'
                                    ? 'h-[2px]'
                                    : 'h-[3px]'
                              "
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
                              class="absolute left-0 top-full z-20 mt-0.5 max-h-72 w-80 overflow-y-auto rounded border border-border bg-card py-1 text-left shadow-md"
                              :data-testid="`plan-choices-${vehicle.vehicleNo}-${compartment.no}`"
                            >
                              <li
                                class="border-b border-border px-3 py-1.5 text-xs font-semibold text-[#2e3648]"
                                :data-testid="`plan-choices-head-${vehicle.vehicleNo}-${compartment.no}`"
                              >
                                {{
                                  t('dispatching.tour.compartmentCapacity', {
                                    no: compartment.no,
                                    volume:
                                      compartment.volumeL !== null
                                        ? formatNumber(compartment.volumeL)
                                        : '?'
                                  })
                                }}
                              </li>
                              <li
                                v-for="line in choicesFor(vehicle.vehicleNo, compartment.no)"
                                :key="lineKey(line)"
                              >
                                <button
                                  type="button"
                                  class="flex w-full cursor-pointer items-baseline justify-between gap-3 px-3 py-1.5 text-left text-xs hover:bg-accent"
                                  :data-testid="`plan-choice-${lineKey(line)}`"
                                  @click="pick(vehicle, compartment, lineKey(line))"
                                >
                                  <span class="min-w-0">
                                    <span class="block font-medium">{{ line.productName }}</span>
                                    <span class="block truncate text-[#7b8794]"
                                      >{{ line.requestNo }} · {{ line.recipientName }}</span
                                    >
                                  </span>
                                  <span class="shrink-0 font-semibold tabular-nums"
                                    >{{ formatNumber(line.quantity) }}
                                    {{ unitLabel(line.unit) }}</span
                                  >
                                </button>
                              </li>
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </template>
  </CardModalShell>

  <ConfirmDialog
    :open="partial !== null"
    :title="t('dispatching.tour.partialTitle')"
    :message="t('dispatching.tour.partialAsk')"
    :confirm-label="t('dispatching.tour.partialContinue')"
    :cancel-label="t('common.cancel')"
    @confirm="confirmPartial"
    @cancel="partial = null"
  />
</template>

<style scoped>
.plan-scroll {
  scrollbar-width: thin;
  scrollbar-color: #64748b transparent;
}
</style>
