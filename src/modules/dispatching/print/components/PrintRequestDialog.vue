<script lang="ts" setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRight, X } from '@lucide/vue'
import { apiErrorMessage } from '@/core/api/apiError'
import { printElement } from '@/utils/printElement'
import { printApi } from '../api/printApi'
import type { BonPrintApi } from '../types/print.types'
import DeliveryNoteSheet from './DeliveryNoteSheet.vue'
import PickupOrderSheet from './PickupOrderSheet.vue'
import './sheet.css'
import sheetCss from './sheet.css?inline'

/**
 * The request page of the report of Business Central, as the guide shows it for « Imprimer BEs »
 * and « Imprimer BLs »: the printer (managed by the browser), the layout, the filter on the bons
 * (ID tournée, N° Bon) and the buttons Envoyer à..., Imprimer, Aperçu & Fermer and Annuler.
 */
const props = defineProps<{
  open: boolean
  kind: 'be' | 'bl'
  tourNo: string
  bonNo?: string
}>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const tourFilter = ref('')
const bonFilter = ref('')
const advanced = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)
const bons = ref<BonPrintApi[]>([])
const previewing = ref(false)
const paper = ref<HTMLElement | null>(null)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    tourFilter.value = props.tourNo
    bonFilter.value = props.bonNo ?? ''
    error.value = null
    bons.value = []
    previewing.value = false
    advanced.value = false
  },
  { immediate: true }
)

const title = computed(() => t(`dispatching.print.dialog.${props.kind}`))
const layout = computed(() =>
  t(props.kind === 'be' ? 'dispatching.print.layoutBe' : 'dispatching.print.layoutBl')
)
/* The BL has one sheet for each order the bon delivers. */
const sheets = computed(() =>
  props.kind === 'be'
    ? bons.value.map((bon) => ({ key: bon.no, bon, delivery: null }))
    : bons.value.flatMap((bon) =>
        bon.deliveries.map((delivery) => ({ key: `${bon.no}-${delivery.orderNo}`, bon, delivery }))
      )
)

async function load(): Promise<boolean> {
  busy.value = true
  error.value = null
  try {
    bons.value = await printApi.bons({
      tourNo: tourFilter.value.trim() || undefined,
      no: bonFilter.value.trim() || undefined
    })
    if (!bons.value.length) {
      error.value = tourFilter.value.trim()
        ? `${t('dispatching.print.nothing')} ${t('dispatching.print.notValidated')}`
        : t('dispatching.print.nothing')
      return false
    }
    await nextTick()
    return true
  } catch (cause) {
    error.value = apiErrorMessage(cause, t('dispatching.print.error'))
    return false
  } finally {
    busy.value = false
  }
}

async function print() {
  if (!(await load())) return
  const printed = printElement(
    paper.value,
    `${title.value} ${tourFilter.value || bonFilter.value}`,
    {
      css: sheetCss
    }
  )
  if (!printed) error.value = t('dispatching.print.popup')
  else emit('close')
}
async function preview() {
  if (await load()) previewing.value = true
}
const ribbon =
  'cursor-pointer px-4 py-1.5 text-sm rounded border border-border text-card-foreground hover:bg-accent transition disabled:opacity-50 disabled:cursor-not-allowed'
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50"
      @click="!busy && emit('close')"
    >
      <div
        v-if="!previewing"
        class="bg-card rounded-lg shadow-lg p-6 w-full mx-4 max-w-xl max-h-[calc(100vh-4rem)] overflow-y-auto"
        :data-testid="`print-request-${kind}`"
        @click.stop
      >
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-semibold text-card-foreground">{{ title }}</h3>
          <button
            type="button"
            class="p-1 text-muted-foreground hover:text-card-foreground rounded transition"
            :aria-label="t('common.close')"
            @click="emit('close')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
        <FormAlerts :error="error" @clear:error="error = null" />
        <div class="space-y-3 mb-4">
          <BaseFormField :label="t('dispatching.print.printer')">
            <select class="w-full rounded border border-input bg-background px-2 py-1.5 text-sm">
              <option>{{ t('dispatching.print.browser') }}</option>
            </select>
          </BaseFormField>
          <BaseFormField :label="t('dispatching.print.layout')">
            <FormInput :model-value="layout" disabled :title="layout" />
          </BaseFormField>
        </div>
        <h4 class="text-base font-semibold text-card-foreground border-b border-border pb-1 mb-3">
          {{ t('dispatching.print.filter') }}
        </h4>
        <div class="space-y-3 mb-4">
          <BaseFormField :label="t('dispatching.print.tourNo')">
            <FormInput v-model="tourFilter" data-testid="print-tour-no" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.print.bonNo')">
            <FormInput v-model="bonFilter" data-testid="print-bon-no" />
          </BaseFormField>
        </div>
        <button
          type="button"
          class="cursor-pointer inline-flex items-center gap-1 text-base font-semibold text-card-foreground border-b border-border w-full pb-1 mb-4 text-left"
          @click="advanced = !advanced"
        >
          {{ t('dispatching.print.advanced') }}
          <ChevronRight class="w-4 h-4 transition" :class="advanced ? 'rotate-90' : ''" />
        </button>
        <div class="flex flex-wrap justify-end gap-2">
          <button type="button" :class="ribbon" disabled :title="t('dispatching.print.sendToHint')">
            {{ t('dispatching.print.sendTo') }}
          </button>
          <button
            type="button"
            :class="ribbon"
            :disabled="busy"
            data-testid="print-run"
            @click="print"
          >
            {{ t('dispatching.print.print') }}
          </button>
          <button
            type="button"
            :class="ribbon"
            :disabled="busy"
            data-testid="print-preview"
            @click="preview"
          >
            {{ t('dispatching.print.preview') }}
          </button>
          <button type="button" :class="ribbon" @click="emit('close')">
            {{ t('dispatching.print.cancel') }}
          </button>
        </div>
      </div>
      <div
        v-else
        class="bg-muted rounded-lg shadow-lg p-4 w-full mx-4 max-w-5xl max-h-[calc(100vh-3rem)] flex flex-col"
        data-testid="print-preview-panel"
        @click.stop
      >
        <div class="flex items-center justify-between mb-3 shrink-0">
          <h3 class="text-lg font-semibold text-card-foreground">
            {{ t('dispatching.print.previewTitle') }} · {{ title }}
          </h3>
          <div class="flex gap-2">
            <button type="button" :class="ribbon" @click="print">
              {{ t('dispatching.print.print') }}
            </button>
            <button type="button" :class="ribbon" @click="emit('close')">
              {{ t('dispatching.print.close') }}
            </button>
          </div>
        </div>
        <div class="min-h-0 flex-1 overflow-auto">
          <div ref="paper">
            <template v-for="sheet in sheets" :key="sheet.key">
              <PickupOrderSheet v-if="kind === 'be'" :bon="sheet.bon" />
              <DeliveryNoteSheet
                v-else-if="sheet.delivery"
                :bon="sheet.bon"
                :delivery="sheet.delivery"
              />
            </template>
          </div>
        </div>
      </div>
      <!-- Printing without preview: the sheets are drawn out of sight. -->
      <div v-if="!previewing" class="fixed -left-[9999px] top-0 w-[210mm]" aria-hidden="true">
        <div ref="paper">
          <template v-for="sheet in sheets" :key="sheet.key">
            <PickupOrderSheet v-if="kind === 'be'" :bon="sheet.bon" />
            <DeliveryNoteSheet
              v-else-if="sheet.delivery"
              :bon="sheet.bon"
              :delivery="sheet.delivery"
            />
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>
