<script lang="ts" setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ListChecks, PackageCheck, Printer, Send } from '@lucide/vue'
import { apiErrorMessage } from '@/core/api/apiError'
import type { CardOpenMode } from '@/composables/cardOpenMode'
import { useEntityCard } from '@/composables/useEntityCard'
import { usePermissions } from '@/composables/usePermissions'
import { formatNumber } from '@/utils/format'
import { printElement } from '@/utils/printElement'
import PrintRequestDialog from '../../print/components/PrintRequestDialog.vue'
import TourForm from '../components/TourForm.vue'
import TourPlanningDialog from '../components/TourPlanningDialog.vue'
import TourStatusPill from '../components/TourStatusPill.vue'
import { tourService } from '../services/tourService'
import { useTourStore } from '../stores/tourStore'
import type { TourApi } from '../types/tour.types'

const props = defineProps<{
  tourNo: string
  initialOpenMode?: CardOpenMode
  showCreateSuccess?: boolean
}>()
const emit = defineEmits<{ close: []; create: [] }>()

const { t } = useI18n()
const store = useTourStore()
const { canUpdate, canInsert } = usePermissions('DISPATCHTOUR')
const formRef = ref<InstanceType<typeof TourForm> | null>(null)

/* The server rewrites the whole header: what the form did not change is sent along. */
const headerOf = (tour: TourApi) => ({
  description: tour.description,
  depotSiteNo: tour.depotSiteNo,
  loadingDate: tour.loadingDate,
  validUntil: tour.validUntil,
  region: tour.region,
  requestNos: [...tour.requestNos],
  pumpRequestNos: [...(tour.pumpRequestNos ?? [])],
  vehicles: tour.vehicles.map((vehicle) => ({
    vehicleNo: vehicle.vehicleNo,
    trailerNo: vehicle.trailerNo,
    driverNo: vehicle.driverNo,
    routeTemplateNo: vehicle.routeTemplateNo ?? null,
    departureTime: vehicle.departureTime ?? '06:00'
  }))
})

const current = ref<TourApi | null>(null)

const {
  item,
  isLoading,
  errorMsg,
  isEditMode,
  isSaving,
  saveError,
  saveSuccess,
  validationErrors,
  isFormDirty,
  hasPrev,
  hasNext,
  sidebarItems,
  enterEditMode,
  cancelEdit,
  saveItem,
  goTo,
  goToPrev,
  goToNext
} = useEntityCard({
  no: () => props.tourNo,
  store,
  form: formRef,
  update: (no, payload) =>
    tourService.update(no, { ...(current.value ? headerOf(current.value) : {}), ...payload }),
  canUpdate,
  label: (record: TourApi) => record.description || record.no,
  saveErrorFallback: t('dispatching.tour.saveError'),
  initialOpenMode: () => props.initialOpenMode,
  justCreated: () => !!props.showCreateSuccess,
  readAfterSave: () => true
})

watch(item, (value) => (current.value = value as TourApi | null), { immediate: true })

/* A tour just created has only its basic information: the card opens in edition so that the orders
 * and the trucks can be added right away (« Ajouter une commande », « Ajouter un camion »). */
watch(
  () => [item.value?.no, props.showCreateSuccess] as const,
  async ([no, created]) => {
    if (!no || !created || props.initialOpenMode === 'view') return
    await nextTick()
    if (!isEditMode.value && canUpdate.value) enterEditMode()
  },
  { immediate: true }
)

const frozen = computed(
  () => item.value?.status === 'validated' || item.value?.status === 'confirmed'
)
const pageTitle = computed(() =>
  item.value
    ? `${item.value.no} · ${item.value.description || item.value.depotName}`
    : t('dispatching.tour.card')
)

const planning = ref(false)

/* « Valider » belongs to the card of a dispatched tour: after a confirmation the tour is validated,
 * the bons are issued and the tour is frozen. What the trucks cannot take stays waiting (partial
 * delivery): only the other checks block. */
const NON_BLOCKING = ['allPlaced', 'capacity']
const canValidate = computed(
  () =>
    item.value?.status === 'dispatched' &&
    !!item.value.plan.length &&
    item.value.checks
      .filter((check) => !NON_BLOCKING.includes(check.code))
      .every((check) => check.ok)
)
/* « Dispatcher » (meeting of 7 December): an explicit action. Saving a plan does not dispatch; the
 * button is offered once a plan is saved, and the tour then reads « Dispatchée ». */
const canDispatch = computed(
  () => item.value?.status === 'entry' && !!item.value.plan.length && canUpdate.value
)
const dispatching = ref(false)
async function dispatchTour() {
  if (!item.value) return
  dispatching.value = true
  try {
    onPlanChanged(await tourService.dispatch(item.value.no))
  } catch (cause) {
    saveError.value = apiErrorMessage(cause, t('dispatching.tour.saveError'))
  } finally {
    dispatching.value = false
  }
}
const asking = ref(false)
const validating = ref(false)
async function validateTour() {
  if (!item.value) return
  validating.value = true
  try {
    const tour = await tourService.validate(item.value.no)
    asking.value = false
    onPlanChanged(tour)
  } catch (cause) {
    asking.value = false
    saveError.value = apiErrorMessage(cause, t('dispatching.tour.saveError'))
  } finally {
    validating.value = false
  }
}
function onPlanChanged(tour: TourApi) {
  store.setCurrentItem(tour)
  void store.fetchItems(store.pagination.page, store.pagination.limit)
}

/* « Imprimer BEs » and « Imprimer BLs » open the request page of the report; « Imprimer le programme » prints the plan. */
const printing = ref<'be' | 'bl' | null>(null)

/* « Imprimer le programme » of a validated tour: the plan of each truck, compartment by compartment. */
const printable = ref<HTMLElement | null>(null)
const print = () => printElement(printable.value, item.value?.no ?? '')
const planRows = computed(() =>
  (item.value?.plan ?? []).map((entry) => {
    const vehicle = item.value?.vehicles.find((v) => v.vehicleNo === entry.vehicleNo)
    const line = item.value?.requestLines.find(
      (l) => l.requestNo === entry.requestNo && l.requestLineNo === entry.requestLineNo
    )
    return {
      key: `${entry.vehicleNo}-${entry.compartmentNo}-${entry.requestNo}`,
      truck: vehicle?.plate ?? entry.vehicleNo,
      compartment: entry.compartmentNo,
      order: entry.requestNo,
      recipient: line?.recipientName ?? '',
      product: line?.productName ?? '',
      quantity: formatNumber(entry.quantity)
    }
  })
)
</script>

<template>
  <CardModalShell
    :page-title="pageTitle"
    :page-number="item?.no"
    :banner-label="t('dispatching.tour.card')"
    :is-loading="isLoading"
    :error-msg="errorMsg"
    :has-data="!!item"
    :is-edit-mode="isEditMode"
    :is-saving="isSaving"
    :actions-disabled="isLoading || isSaving"
    :save-error="saveError"
    :save-success="saveSuccess"
    :save-success-message="t('dispatching.tour.saveSuccess')"
    :sidebar-items="sidebarItems"
    :current-no="item?.no ?? null"
    :has-prev="hasPrev"
    :has-next="hasNext"
    :show-edit="canUpdate && item?.status === 'entry'"
    :show-title-new-button="canInsert"
    :has-unsaved-changes="isFormDirty"
    :can-save="isFormDirty && !!formRef?.isComplete"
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
      <TourStatusPill v-if="item" :status="item.status" />
    </template>
    <template v-if="item && !isEditMode && !isFormDirty" #action-buttons>
      <!-- By status (meeting of 6 December): En saisie has « Planifier » (and the pencil to modify);
           Dispatchée has « Voir le dispatching » and « Valider »; once validated, « Voir le plan ». -->
      <button
        type="button"
        class="cursor-pointer inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium rounded transition disabled:opacity-50"
        :class="
          item.status === 'dispatched'
            ? 'border border-border text-card-foreground hover:bg-accent'
            : 'text-primary-foreground bg-primary hover:opacity-90'
        "
        :disabled="isSaving || (!frozen && (!item.requestNos.length || !item.vehicles.length))"
        :title="
          !frozen && (!item.requestNos.length || !item.vehicles.length)
            ? t('dispatching.tour.planDisabled')
            : undefined
        "
        data-testid="tour-plan"
        @click="planning = true"
      >
        <ListChecks class="w-4 h-4" />
        {{
          frozen
            ? t('dispatching.tour.seePlan')
            : item.status === 'dispatched'
              ? t('dispatching.tour.seeDispatching')
              : t('dispatching.tour.plan')
        }}
      </button>
      <button
        v-if="canDispatch"
        type="button"
        class="cursor-pointer inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium text-primary-foreground bg-primary rounded hover:opacity-90 transition disabled:opacity-50"
        :disabled="isSaving || dispatching"
        data-testid="tour-dispatch"
        @click="dispatchTour"
      >
        <Send class="w-4 h-4" /> {{ t('dispatching.tour.dispatch') }}
      </button>
      <button
        v-if="item.status === 'dispatched' && canUpdate"
        type="button"
        class="cursor-pointer inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium text-primary-foreground bg-primary rounded hover:opacity-90 transition disabled:opacity-50"
        :disabled="isSaving || !canValidate"
        :title="!canValidate ? t('dispatching.tour.validateHint') : undefined"
        data-testid="tour-validate"
        @click="asking = true"
      >
        <PackageCheck class="w-4 h-4" /> {{ t('dispatching.tour.validate') }}
      </button>
      <template v-if="frozen">
        <button
          type="button"
          class="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded border border-border text-card-foreground hover:bg-accent transition"
          data-testid="tour-print-be"
          @click="printing = 'be'"
        >
          <Printer class="w-4 h-4" /> {{ t('dispatching.print.be') }}
        </button>
        <button
          type="button"
          class="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded border border-border text-card-foreground hover:bg-accent transition"
          data-testid="tour-print-bl"
          @click="printing = 'bl'"
        >
          <Printer class="w-4 h-4" /> {{ t('dispatching.print.bl') }}
        </button>
        <button
          type="button"
          class="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded border border-border text-card-foreground hover:bg-accent transition"
          data-testid="tour-print"
          @click="print"
        >
          <Printer class="w-4 h-4" /> {{ t('dispatching.print.program') }}
        </button>
      </template>
    </template>
    <template #form>
      <div class="min-h-0 flex flex-col h-full">
        <div class="sticky top-0 z-20 shrink-0 pt-1 px-6">
          <LoadingBar
            v-if="isLoading || isSaving"
            :height="2"
            bar-color="var(--color-primary)"
            track-color="rgba(0,0,0,0.2)"
          />
        </div>
        <div
          class="flex-1 min-h-0 overflow-y-auto transition-opacity duration-200"
          :class="isSaving ? 'opacity-60 pointer-events-none select-none' : ''"
        >
          <p
            v-if="frozen && item"
            class="mx-6 mt-4 rounded border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
          >
            {{ t('dispatching.tour.frozen') }}
          </p>
          <TourForm
            :key="item?.modifiedAt"
            ref="formRef"
            :initial-data="item ?? {}"
            :disabled="!isEditMode || isSaving"
            :validation-errors="validationErrors"
          />
        </div>
      </div>
    </template>
  </CardModalShell>

  <!-- Kept out of sight: the paper plan of the tour, used by « Imprimer ». -->
  <div v-if="item" class="fixed -left-[9999px] top-0 w-[800px]" aria-hidden="true">
    <div ref="printable">
      <h3>{{ item.no }} · {{ item.description }}</h3>
      <p>{{ item.depotName }} · {{ item.loadingDate }}</p>
      <table>
        <thead>
          <tr>
            <th>{{ t('dispatching.tour.vehicle') }}</th>
            <th>{{ t('planning.pickup.compartment') }}</th>
            <th>{{ t('dispatching.bon.order') }}</th>
            <th>{{ t('planning.pickup.recipient') }}</th>
            <th>{{ t('planning.pickup.product') }}</th>
            <th>L</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in planRows" :key="row.key">
            <td>{{ row.truck }}</td>
            <td>{{ row.compartment }}</td>
            <td>{{ row.order }}</td>
            <td>{{ row.recipient }}</td>
            <td>{{ row.product }}</td>
            <td>{{ row.quantity }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <PrintRequestDialog
    v-if="item"
    :open="printing !== null"
    :kind="printing ?? 'be'"
    :tour-no="item.no"
    @close="printing = null"
  />

  <ConfirmDialog
    :open="asking"
    :title="t('dispatching.tour.validate')"
    :message="t('dispatching.tour.validateAsk')"
    confirm-first
    :confirm-label="t('common.yes')"
    :cancel-label="t('common.no')"
    :loading="validating"
    @confirm="validateTour"
    @cancel="asking = false"
  />

  <TourPlanningDialog
    v-if="item"
    :open="planning"
    :tour="item"
    :editable="canUpdate && !frozen"
    @close="planning = false"
    @changed="onPlanChanged"
  />
</template>
