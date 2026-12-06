<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { AlertTriangle, PackageCheck, Printer } from '@lucide/vue'
import type { SubListColumn } from '@/components/shared/RecordSubList.vue'
import { apiErrorMessage } from '@/core/api/apiError'
import type { CardOpenMode } from '@/composables/cardOpenMode'
import type { EntityFormExpose } from '@/composables/useEntityForm'
import { useEntityCard } from '@/composables/useEntityCard'
import { usePermissions } from '@/composables/usePermissions'
import { formatDateTime, formatNumber } from '@/utils/format'
import { pickupApi } from '@/modules/planning/loading/api/pickupApi'
import PickupConfirmDialog from '@/modules/planning/loading/components/PickupConfirmDialog.vue'
import type { PickupEntryInput, PickupNoteApi } from '@/modules/planning/loading/types/pickup.types'
import PrintRequestDialog from '../../print/components/PrintRequestDialog.vue'
import BonForm from '../components/BonForm.vue'
import BonIncidentDialog from '../components/BonIncidentDialog.vue'
import BonStatusPill from '../components/BonStatusPill.vue'
import { bonApi } from '../api/bonApi'
import type { BonIncidentApi, UnitaryBonInput } from '../types/bon.types'
import { useBonStore } from '../stores/bonStore'

const props = defineProps<{
  bonNo: string
  initialOpenMode?: CardOpenMode
  showCreateSuccess?: boolean
}>()
const emit = defineEmits<{ close: []; create: [] }>()

const { t } = useI18n()
const store = useBonStore()
const { canInsert, canUpdate: canUpdateBon } = usePermissions('DISPATCHBON')
const { canUpdate: canOperate } = usePermissions('LOADING')
const formRef = ref<EntityFormExpose | null>(null)
const note = ref<PickupNoteApi | null>(null)

/* A bon made for one order is filled by hand while issued; the one of a tour only changes its depot. */
const isEditable = computed(() => {
  const row = store.items.find((bon) => bon.no === props.bonNo)
  if (!row || row.status !== 'issued') return false
  if (row.kind === 'unitary') return canUpdateBon.value
  return canOperate.value && !!note.value && note.value.status !== 'confirmed'
})

const {
  item,
  isLoading,
  errorMsg,
  isEditMode,
  isSaving,
  saveError,
  saveSuccess,
  sidebarItems,
  hasPrev,
  hasNext,
  isFormDirty,
  enterEditMode,
  cancelEdit,
  saveItem,
  goTo,
  goToPrev,
  goToNext
} = useEntityCard({
  no: () => props.bonNo,
  store,
  form: formRef,
  update: async (no, payload) => {
    const values = payload as UnitaryBonInput & { depotSiteNo?: string }
    if (item.value?.kind === 'tour') {
      if (values.depotSiteNo && values.depotSiteNo !== item.value.depotSiteNo) {
        await pickupApi.changeSite(no, values.depotSiteNo)
      }
      return (await bonApi.getById(no)) as never
    }
    return bonApi.updateUnitary(no, values)
  },
  canUpdate: isEditable,
  label: (record) => record.plate || record.no,
  saveErrorFallback: t('dispatching.bon.actionError'),
  initialOpenMode: () => props.initialOpenMode,
  justCreated: () => !!props.showCreateSuccess
})

const busy = ref(false)
const isTour = computed(() => item.value?.kind === 'tour')
const incidents = ref<BonIncidentApi[]>([])

async function loadNote() {
  note.value = null
  if (!item.value || item.value.kind !== 'tour') return
  try {
    note.value = await pickupApi.note(item.value.no)
  } catch {
    note.value = null
  }
}
async function loadIncidents() {
  incidents.value = []
  if (!item.value) return
  try {
    incidents.value = await bonApi.incidents(item.value.no)
  } catch {
    incidents.value = []
  }
}
watch(
  () => [item.value?.no, item.value?.status],
  () => void Promise.all([loadNote(), loadIncidents()]),
  { immediate: true }
)

async function refresh() {
  await store.fetchItemById(props.bonNo, { silent: true })
  await store.fetchItems(store.pagination.page, store.pagination.limit)
  await Promise.all([loadNote(), loadIncidents()])
}

async function run(step: () => Promise<unknown>) {
  busy.value = true
  saveError.value = null
  try {
    await step()
    await refresh()
  } catch (cause) {
    saveError.value = apiErrorMessage(cause, t('dispatching.bon.actionError'))
  } finally {
    busy.value = false
  }
}

/* ---- Imprimer: the bon d'enlèvement or the bon de livraison PBL et FO of this bon ---- */
const printMenu = ref(false)
const printing = ref<'be' | 'bl' | null>(null)
function openPrint(kind: 'be' | 'bl') {
  printMenu.value = false
  printing.value = kind
}

/* ---- Valider...: a bon of a tour confirms the pickup; a bon of one order asks about the invoice ---- */
const validating = ref(false)
const invoice = ref(false)
const confirming = ref<PickupNoteApi | null>(null)
const confirmPickup = (documentRef: string, entries: PickupEntryInput[]) =>
  run(async () => {
    await pickupApi.confirm(props.bonNo, documentRef, entries)
    confirming.value = null
  })
async function confirmUnitary() {
  await run(() => bonApi.confirmUnitary(props.bonNo, invoice.value))
  validating.value = false
}
function startValidate() {
  saveError.value = null
  if (isTour.value) confirming.value = note.value
  else {
    invoice.value = false
    validating.value = true
  }
}

/* ---- Signaler un incident ---- */
const reporting = ref(false)
const afterIncident = async () => {
  reporting.value = false
  await refresh()
}

const expanded = ref({ loading: true, deliveries: true, incidents: true })

/* ---- The ribbon of the document: Valider..., Imprimer | Signaler un incident ---- */
interface BonAction {
  key: string
  label: string
  icon: typeof Printer
  group: 'main' | 'incident'
  primary?: boolean
  danger?: boolean
  hidden?: boolean
  run: () => void
}
const actions = computed<BonAction[]>(() => {
  const bon = item.value
  if (!bon) return []
  const open =
    bon.status === 'issued' || bon.status === 'sent'
      ? bon.kind === 'tour'
        ? canOperate.value && !!note.value
        : canUpdateBon.value
      : false
  const canConfirm =
    open &&
    (bon.kind === 'unitary' ||
      (note.value?.orderStatus === 'confirmed' && note.value.status !== 'confirmed'))
  const hasOpenDelivery =
    bon.kind === 'unitary' || !!note.value?.deliveries.some((delivery) => delivery.state === 'open')
  return [
    {
      key: 'validate',
      label: t('dispatching.bon.validateEllipsis'),
      icon: PackageCheck,
      group: 'main',
      primary: true,
      hidden: !canConfirm,
      run: startValidate
    },
    {
      key: 'print',
      label: t('planning.pickup.print'),
      icon: Printer,
      group: 'main',
      run: () => (printMenu.value = !printMenu.value)
    },
    {
      key: 'incident',
      label: t('dispatching.bon.incident'),
      icon: AlertTriangle,
      group: 'incident',
      hidden: !open || !hasOpenDelivery,
      run: () => ((saveError.value = null), (reporting.value = true))
    }
  ].filter((action) => !action.hidden) as BonAction[]
})

const buttonClass =
  'cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded border transition disabled:opacity-50 disabled:cursor-not-allowed'
const styleOf = (action: BonAction) =>
  action.primary
    ? 'font-medium text-primary-foreground bg-primary border-primary hover:opacity-90'
    : 'text-card-foreground border-border hover:bg-accent'

/* ---- Sections: what is loaded, the deliveries, the incidents ---- */
const loadingRows = computed(() =>
  (note.value?.compartments ?? []).flatMap((compartment) =>
    compartment.entries.map((entry) => ({
      key: `${compartment.no}-${entry.lineNo}`,
      compartment: compartment.no
        ? `${t('planning.pickup.compartmentNo', { no: compartment.no })}${compartment.volumeL ? ` · ${formatNumber(compartment.volumeL)} L` : ''}`
        : t('planning.pickup.oneSpace'),
      recipient: entry.recipientName,
      product: entry.productName,
      expected: `${formatNumber(entry.expectedQuantity)} ${entry.unit}`,
      loaded:
        entry.loadedQuantity === null ? '-' : `${formatNumber(entry.loadedQuantity)} ${entry.unit}`,
      measures:
        entry.isFuel && entry.temperatureC !== null
          ? t('planning.pickup.fuelMeasures', {
              temperature: formatNumber(entry.temperatureC, 1),
              density: formatNumber(entry.density, 3),
              volume: formatNumber(entry.volume15L)
            })
          : entry.isFuel
            ? t('planning.pickup.fuelToMeasure')
            : '-'
    }))
  )
)
const loadingColumns = computed<SubListColumn[]>(() => [
  { sortKey: 'compartment', label: t('planning.pickup.compartment') },
  { sortKey: 'recipient', label: t('planning.pickup.recipient'), filter: true },
  { sortKey: 'product', label: t('planning.pickup.product'), filter: true },
  { sortKey: 'expected', label: t('planning.pickup.expected'), align: 'right' },
  { sortKey: 'loaded', label: t('planning.pickup.loaded'), align: 'right' },
  { sortKey: 'measures', label: t('planning.pickup.measures') }
])
const deliveryRows = computed(() =>
  (note.value?.deliveries ?? []).map((delivery) => ({
    pointNo: delivery.pointNo,
    recipient: delivery.recipientName,
    point: delivery.deliveryPointName,
    products: delivery.products,
    state: t(`planning.pickup.ops.state.${delivery.state}`, {
      no: delivery.deviatedToRequestNo ?? ''
    })
  }))
)
const deliveryColumns = computed<SubListColumn[]>(() => [
  { sortKey: 'recipient', label: t('planning.pickup.recipient') },
  { sortKey: 'point', label: t('dispatching.tour.col.deliveryPoint') },
  { sortKey: 'products', label: t('planning.pickup.product') },
  { sortKey: 'state', label: t('dispatching.bon.col.status'), filter: true }
])
const incidentColumns = computed<SubListColumn[]>(() => [
  { sortKey: 'at', label: t('dispatching.bon.incident.date') },
  { sortKey: 'incidentType', label: t('dispatching.bon.incident.type'), filter: true },
  { sortKey: 'reasonType', label: t('dispatching.bon.incident.reasonType'), filter: true },
  { sortKey: 'reasonCode', label: t('dispatching.bon.incident.reasonCode') },
  { sortKey: 'detail', label: t('dispatching.bon.incident.detail') },
  { sortKey: 'comment', label: t('dispatching.bon.incident.notes') }
])
const incidentRows = computed(() =>
  incidents.value.map((entry) => ({ ...entry, at: formatDateTime(entry.at) }))
)
const showActions = computed(() => !!item.value && !isEditMode.value && !isFormDirty.value)
</script>

<template>
  <CardModalShell
    :page-title="
      item ? [item.no, item.plate].filter(Boolean).join(' · ') : t('dispatching.bon.card')
    "
    :page-number="item?.no"
    :banner-label="t('dispatching.bon.card')"
    :is-loading="isLoading"
    :error-msg="errorMsg"
    :has-data="!!item"
    :is-edit-mode="isEditMode"
    :is-saving="isSaving"
    :actions-disabled="isLoading || isSaving || busy"
    :save-error="saveError"
    :save-success="saveSuccess"
    :sidebar-items="sidebarItems"
    :current-no="item?.no ?? null"
    :has-prev="hasPrev"
    :has-next="hasNext"
    :show-edit="isEditable"
    :show-title-new-button="canInsert"
    @close="emit('close')"
    @save="saveItem"
    @enter-edit="enterEditMode"
    @cancel-edit="cancelEdit"
    @go-prev="goToPrev"
    @go-next="goToNext"
    @select-sidebar="goTo"
    @create="emit('create')"
    @clear-save-error="saveError = null"
  >
    <template #title-badges>
      <BonStatusPill v-if="item" :status="item.status" />
    </template>

    <template v-if="showActions && actions.length" #action-buttons>
      <div class="flex flex-wrap items-center gap-2" data-testid="bon-actions">
        <template v-for="(action, index) in actions" :key="action.key">
          <span
            v-if="index > 0 && actions[index - 1]!.group !== action.group"
            class="w-px h-6 bg-border mx-1"
            aria-hidden="true"
          />
          <div class="relative">
            <button
              type="button"
              :class="[buttonClass, styleOf(action)]"
              :disabled="busy"
              :data-testid="`bon-${action.key}`"
              @click="action.run()"
            >
              <component :is="action.icon" class="w-4 h-4" />
              {{ action.label }}
            </button>
            <div
              v-if="action.key === 'print' && printMenu"
              class="absolute left-0 top-full mt-1 z-20 min-w-56 rounded border border-border bg-card shadow-md py-1"
            >
              <button
                type="button"
                class="cursor-pointer block w-full text-left px-3 py-1.5 text-sm hover:bg-accent"
                data-testid="bon-print-be"
                @click="openPrint('be')"
              >
                {{ t('dispatching.print.dialog.be') }}
              </button>
              <button
                type="button"
                class="cursor-pointer block w-full text-left px-3 py-1.5 text-sm hover:bg-accent"
                data-testid="bon-print-bl"
                @click="openPrint('bl')"
              >
                {{ t('dispatching.print.dialog.bl') }}
              </button>
            </div>
          </div>
        </template>
      </div>
    </template>

    <template #form>
      <BonForm v-if="item" ref="formRef" :initial-data="item" :disabled="!isEditMode">
        <template v-if="isTour">
          <FormSection
            id="bon-loading"
            v-model:open="expanded.loading"
            :title="t('dispatching.bon.form.loading')"
            :summary="[`${loadingRows.length}`]"
          >
            <div class="xl:col-span-2 min-w-0">
              <RecordSubList
                :rows="loadingRows"
                :columns="loadingColumns"
                row-key="key"
                :empty-text="t('dispatching.bon.noLoading')"
              />
            </div>
          </FormSection>
          <FormSection
            v-model:open="expanded.deliveries"
            :title="t('dispatching.bon.form.deliveries')"
            :summary="[`${deliveryRows.length}`]"
          >
            <div class="xl:col-span-2 min-w-0">
              <RecordSubList
                :rows="deliveryRows"
                :columns="deliveryColumns"
                row-key="pointNo"
                :empty-text="t('dispatching.bon.noDeliveries')"
              />
            </div>
          </FormSection>
        </template>
        <FormSection
          id="bon-incidents"
          v-model:open="expanded.incidents"
          :title="t('dispatching.bon.incidents')"
          :summary="[`${incidentRows.length}`]"
        >
          <div class="xl:col-span-2 min-w-0">
            <RecordSubList
              :rows="incidentRows"
              :columns="incidentColumns"
              row-key="no"
              :empty-text="t('dispatching.bon.noIncidents')"
            />
          </div>
        </FormSection>
      </BonForm>
    </template>
  </CardModalShell>

  <PrintRequestDialog
    v-if="item"
    :open="printing !== null"
    :kind="printing ?? 'be'"
    :tour-no="item.tourNo"
    :bon-no="item.no"
    @close="printing = null"
  />

  <PickupConfirmDialog
    :note="confirming"
    :loading="busy"
    :error="saveError"
    @confirm="confirmPickup"
    @cancel="((confirming = null), (saveError = null))"
  />

  <BonIncidentDialog
    v-if="item"
    :open="reporting"
    :bon="item"
    :note="note"
    @close="reporting = false"
    @done="afterIncident"
  />

  <!-- Valider... of a bon made for one order: with or without invoice (GU Logistique Livraison, 2.3). -->
  <ConfirmDialog
    :open="validating"
    :title="t('dispatching.bon.validate')"
    :confirm-label="t('dispatching.bon.ok')"
    :cancel-label="t('common.cancel')"
    :loading="busy"
    panel-class="max-w-lg"
    @confirm="confirmUnitary"
    @cancel="validating = false"
  >
    <fieldset class="space-y-3" data-testid="bon-validate-options">
      <label class="flex items-start gap-2 cursor-pointer text-sm text-card-foreground">
        <input v-model="invoice" type="radio" name="bon-invoice" :value="false" class="mt-1" />
        <span>{{ t('dispatching.bon.confirmNoInvoice') }}</span>
      </label>
      <label class="flex items-start gap-2 cursor-pointer text-sm text-card-foreground">
        <input v-model="invoice" type="radio" name="bon-invoice" :value="true" class="mt-1" />
        <span>{{ t('dispatching.bon.confirmInvoice') }}</span>
      </label>
    </fieldset>
  </ConfirmDialog>
</template>
