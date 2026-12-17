<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatNumber } from '@/utils/format'
import type { PickupEntryInput, PickupNoteApi } from '../types/pickup.types'

/**
 * Confirming the pickup (TRS03-US04): the reference of the document handed over by the site
 * (the BSL for fuel) and, compartment by compartment, the loaded quantity and, for fuel, the
 * temperature, the density and the volume at 15 °C.
 */
const props = defineProps<{
  note: PickupNoteApi | null
  loading?: boolean
  error?: string | null
}>()
const emit = defineEmits<{
  confirm: [documentRef: string, entries: PickupEntryInput[]]
  cancel: []
}>()
const { t } = useI18n()

type Row = PickupEntryInput & {
  key: string
  title: string
  recipient: string
  product: string
  volumeL: number | null
  unit: string
  isFuel: boolean
  expected: number
  densityMin: number | null
  densityMax: number | null
}
const documentRef = ref('')
const rows = ref<Row[]>([])

watch(
  () => props.note,
  (note) => {
    documentRef.value = note?.documentRef ?? ''
    rows.value = (note?.compartments ?? []).flatMap((compartment) =>
      compartment.entries.map((entry) => ({
        key: `${compartment.no}-${entry.lineNo}`,
        title: compartment.no
          ? t('planning.pickup.compartmentNo', { no: compartment.no })
          : t('planning.pickup.oneSpace'),
        recipient: entry.recipientName,
        product: entry.productName,
        volumeL: compartment.volumeL,
        unit: entry.unit,
        isFuel: entry.isFuel,
        expected: entry.expectedQuantity,
        compartmentNo: compartment.no,
        lineNo: entry.lineNo,
        loadedQuantity: entry.loadedQuantity ?? entry.expectedQuantity,
        temperatureC: entry.temperatureC,
        density: entry.density,
        densityMin: entry.densityMin ?? null,
        densityMax: entry.densityMax ?? null,
        volume15L: entry.volume15L
      }))
    )
  },
  { immediate: true }
)

/* The panel follows the number of compartments: one narrow column, then two columns that widen
 * with the count, so that 2, 3 or 4 compartments show without scrolling. */
const panelClass = computed(() =>
  rows.value.length <= 1 ? 'max-w-lg' : rows.value.length === 2 ? 'max-w-4xl' : 'max-w-5xl'
)
const twoColumns = computed(() => rows.value.length > 1)

/* The number fields may hand back text: read them as numbers. */
const num = (value: unknown) =>
  value === '' || value === null || value === undefined ? NaN : Number(value)
const filled = (value: unknown) => Number.isFinite(num(value))
const valid = computed(
  () =>
    !!documentRef.value.trim() &&
    rows.value.every(
      (row) =>
        filled(row.loadedQuantity) &&
        num(row.loadedQuantity) >= 0 &&
        (!row.isFuel || (filled(row.temperatureC) && filled(row.density) && filled(row.volume15L)))
    )
)

function confirm() {
  emit(
    'confirm',
    documentRef.value.trim(),
    rows.value.map((row) => ({
      compartmentNo: row.compartmentNo,
      lineNo: row.lineNo,
      loadedQuantity: Number(row.loadedQuantity),
      temperatureC: row.isFuel ? Number(row.temperatureC) : null,
      density: row.isFuel ? Number(row.density) : null,
      volume15L: row.isFuel ? Number(row.volume15L) : null
    }))
  )
}
</script>

<template>
  <ConfirmDialog
    :open="!!note"
    :title="t('planning.pickup.confirmTitle', { no: note?.orderNo ?? '' })"
    :confirm-label="t('planning.pickup.confirm')"
    :confirm-disabled="!valid"
    :loading="loading"
    :panel-class="panelClass"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <div class="space-y-4">
      <FormAlerts :error="error ?? null" />
      <BaseFormField :label="t('planning.pickup.documentRef')" required>
        <FormInput v-model="documentRef" :maxlength="40" />
        <p class="text-xs text-muted-foreground mt-1">{{ t('planning.pickup.documentRefHint') }}</p>
      </BaseFormField>
      <div :class="twoColumns ? 'grid gap-4 sm:grid-cols-2' : 'space-y-4'">
        <section
          v-for="row in rows"
          :key="row.key"
          class="min-w-0 rounded-md border border-border p-3 space-y-3"
          :data-testid="`pickup-card-${row.key}`"
        >
          <header class="border-b-2 border-primary pb-2">
            <div class="flex items-start justify-between gap-2">
              <h4 class="text-sm font-semibold text-card-foreground">{{ row.title }}</h4>
              <span
                class="shrink-0 rounded-full bg-info-bg px-2 py-0.5 text-xs font-medium text-info"
              >
                {{ row.product }}
              </span>
            </div>
            <p class="mt-0.5 text-xs text-muted-foreground">
              <template v-if="row.volumeL">{{ formatNumber(row.volumeL) }} L · </template>
              {{ row.recipient }}
            </p>
          </header>
          <div class="grid gap-3 sm:grid-cols-2">
            <BaseFormField
              :label="t('planning.pickup.loadedQuantity', { unit: row.unit })"
              required
            >
              <FormInput v-model="row.loadedQuantity" type="number" :min="0" />
              <p class="text-xs text-info mt-1">
                {{ t('planning.pickup.expectedHint', { quantity: formatNumber(row.expected) }) }}
              </p>
            </BaseFormField>
            <template v-if="row.isFuel">
              <BaseFormField :label="t('planning.pickup.temperature')" required>
                <FormInput v-model="row.temperatureC" type="number" />
              </BaseFormField>
              <BaseFormField :label="t('planning.pickup.volume15')" required>
                <FormInput v-model="row.volume15L" type="number" :min="0" />
              </BaseFormField>
              <BaseFormField :label="t('planning.pickup.density')" required>
                <FormInput v-model="row.density" type="number" :step="0.001" />
                <p
                  v-if="row.densityMin != null && row.densityMax != null"
                  class="text-xs text-info mt-1"
                >
                  {{
                    t('planning.pickup.densityHint', {
                      min: formatNumber(row.densityMin, 3),
                      max: formatNumber(row.densityMax, 3)
                    })
                  }}
                </p>
              </BaseFormField>
            </template>
          </div>
        </section>
      </div>
    </div>
  </ConfirmDialog>
</template>
