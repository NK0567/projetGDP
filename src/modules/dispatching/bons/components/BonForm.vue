<script lang="ts" setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import PaginationBar from '@/components/shared/PaginationBar.vue'
import type { SubListColumn } from '@/components/shared/RecordSubList.vue'
import { useEntityForm } from '@/composables/useEntityForm'
import { formatDate, formatDateTime, formatNumber } from '@/utils/format'
import { bonApi } from '../api/bonApi'
import type { BonApi } from '../types/bon.types'

/**
 * The form of a bon. A bon of a tour is read: its truck, driver and depot come from the plan and
 * change only through the operations of the card. A bon made for one order is filled at the
 * depot: truck, driver, BSL number, volumes and measures (GU Logistique Livraison, 2.3).
 */
const props = withDefaults(defineProps<{ initialData?: Partial<BonApi>; disabled?: boolean }>(), {
  initialData: () => ({}),
  disabled: false
})
const { t } = useI18n()

const unitary = computed(() => props.initialData.unitary ?? null)
const flat = (bon: Partial<BonApi>) => ({
  vehicleNo: bon.unitary?.vehicleNo ?? '',
  driverName: bon.driverName ?? '',
  permit: bon.unitary?.permit ?? '',
  carrierName: bon.unitary?.carrierName ?? '',
  depotSiteNo: bon.unitary?.depotSiteNo ?? bon.depotSiteNo ?? '',
  bslNo: bon.documentRef ?? '',
  bslDate: bon.unitary?.bslDate ?? null,
  docRef: bon.unitary?.docRef ?? '',
  customsRegime: bon.unitary?.customsRegime ?? '',
  destination: bon.unitary?.destination ?? '',
  vesselName: bon.unitary?.vesselName ?? '',
  validUntil: bon.unitary?.validUntil ?? null,
  notes: bon.unitary?.notes ?? '',
  pickedUp: bon.unitary?.pickedUp ?? 0,
  volume15: bon.unitary?.volume15 ?? 0,
  temperature: bon.unitary?.temperature ?? null,
  density: bon.unitary?.density ?? null
})

const { draft, expose } = useEntityForm({
  initialData: () => flat(props.initialData),
  empty: () => flat({}),
  required: ['depotSiteNo'],
  labelOf: (field) => t(`dispatching.bon.${field}`)
})
defineExpose(expose)

/* « Lignes »: the single line of the bon, in the sub-list used everywhere in the cards; the
 * volumes and measures to fill are inputs in their cells. */
const lineColumns = computed<SubListColumn[]>(() => [
  { sortKey: 'article', label: t('dispatching.bon.line.article'), minW: '100px' },
  { sortKey: 'product', label: t('dispatching.bon.line.product'), minW: '130px' },
  { sortKey: 'toPickUp', label: t('dispatching.bon.line.toPickUp'), align: 'right' },
  { sortKey: 'pickedUp', label: t('dispatching.bon.line.pickedUp'), minW: '130px' },
  { sortKey: 'volume15', label: t('dispatching.bon.line.volume15'), minW: '130px' },
  { sortKey: 'toDeliver', label: t('dispatching.bon.line.toDeliver'), align: 'right' },
  { sortKey: 'toInvoice', label: t('dispatching.bon.line.toInvoice'), align: 'right' },
  { sortKey: 'shipped', label: t('dispatching.bon.line.shipped'), align: 'right' },
  { sortKey: 'unit', label: t('dispatching.bon.line.unit') },
  { sortKey: 'temperature', label: t('dispatching.bon.line.temperature'), minW: '110px' },
  { sortKey: 'density', label: t('dispatching.bon.line.density'), minW: '110px' }
])
const lineRows = computed(() => [
  {
    article: props.initialData.unitary?.productNo ?? '',
    product: props.initialData.products ?? '',
    toPickUp: formatNumber(props.initialData.litres ?? 0),
    pickedUp: null,
    volume15: null,
    toDeliver: formatNumber(props.initialData.litres ?? 0),
    toInvoice: '0',
    shipped: '0,00',
    unit: t('dispatching.bon.litre'),
    temperature: null,
    density: null
  }
])

/* Code camion: choosing a truck fills driver, permit and carrier (GU Logistique Livraison, 2.3). */
async function onTruck(value: string) {
  draft.vehicleNo = value
  if (!value) return
  try {
    const truck = await bonApi.truck(value)
    draft.driverName = truck.driverName ?? ''
    draft.permit = truck.licenceNo ?? ''
    draft.carrierName = truck.carrierName ?? ''
  } catch {
    /* the lookup only helps: the fields stay editable */
  }
}

const open = ref({ general: true, measures: true })
const number = (value: unknown) => (value === '' || value === null ? null : Number(value))
</script>

<template>
  <div class="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
    <!-- « Général » of the bon, field by field as the card of the guide (GU Logistique Livraison, 2.3). -->
    <FormSection
      v-model:open="open.general"
      :title="t('dispatching.bon.form.general')"
      :summary="[initialData.no, initialData.products]"
    >
      <div class="space-y-3 min-w-0">
        <BaseFormField :label="t('dispatching.bon.depot')">
          <ReferenceLookup
            v-model="draft.depotSiteNo"
            reference-key="depotSites"
            :modal-title="t('dispatching.bon.depot')"
            detail-path="/fleet/sites"
            :disabled="disabled"
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.bslDate')">
          <DateFormInput
            v-if="initialData.kind === 'unitary'"
            v-model="draft.bslDate"
            :disabled="disabled"
          />
          <FormInput v-else :model-value="formatDate(initialData.confirmedAt ?? null)" disabled />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.tourId')">
          <FormInput
            :model-value="
              initialData.kind === 'tour' ? initialData.tourNo : t('dispatching.bon.noTourId')
            "
            disabled
            class="bg-muted opacity-60"
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.plate')">
          <ReferenceLookup
            v-if="initialData.kind === 'unitary'"
            :model-value="draft.vehicleNo"
            reference-key="motorizedVehicles"
            :modal-title="t('dispatching.bon.plate')"
            detail-path="/fleet/vehicles"
            :disabled="disabled"
            @update:model-value="onTruck($event as string)"
          />
          <FormInput
            v-else
            :model-value="
              initialData.trailerPlate
                ? `${initialData.plate} · ${initialData.trailerPlate}`
                : (initialData.plate ?? '')
            "
            disabled
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.driver')">
          <FormInput
            v-if="initialData.kind === 'unitary'"
            v-model="draft.driverName"
            :maxlength="80"
            :disabled="disabled"
          />
          <FormInput v-else :model-value="initialData.driverName || '-'" disabled />
        </BaseFormField>
        <template v-if="initialData.kind === 'unitary'">
          <BaseFormField :label="t('dispatching.bon.permit')">
            <FormInput v-model="draft.permit" :maxlength="40" :disabled="disabled" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.carrier')">
            <FormInput v-model="draft.carrierName" :maxlength="80" :disabled="disabled" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.notes')">
            <FormInput v-model="draft.notes" :maxlength="200" :disabled="disabled" />
          </BaseFormField>
        </template>
        <BaseFormField :label="t('dispatching.bon.beConfirmed')">
          <ToggleSwitch :model-value="initialData.status === 'confirmed'" disabled />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.validUntilField')">
          <DateFormInput
            v-if="initialData.kind === 'unitary'"
            v-model="draft.validUntil"
            :disabled="disabled"
          />
          <FormInput v-else :model-value="formatDate(initialData.validUntil ?? null)" disabled />
        </BaseFormField>
      </div>
      <div class="space-y-3 min-w-0">
        <BaseFormField :label="t('dispatching.bon.preparedBy')">
          <FormInput
            :model-value="initialData.createdBy ?? ''"
            class="bg-muted opacity-60"
            disabled
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.validatedBy')">
          <FormInput
            :model-value="initialData.validatedBy ?? ''"
            class="bg-muted opacity-60"
            disabled
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.createdOn')">
          <FormInput
            :model-value="formatDate(initialData.createdAt ?? null)"
            class="bg-muted opacity-60"
            disabled
          />
        </BaseFormField>
        <template v-if="initialData.kind === 'unitary'">
          <BaseFormField :label="t('dispatching.bon.docRef')">
            <FormInput v-model="draft.docRef" :maxlength="40" :disabled="disabled" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.customsRegime')">
            <FormInput v-model="draft.customsRegime" :maxlength="40" :disabled="disabled" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.bslNo')">
            <FormInput
              v-model="draft.bslNo"
              :maxlength="40"
              :disabled="disabled"
              data-testid="bon-bsl"
            />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.refClient')">
            <FormInput model-value="" class="bg-muted opacity-60" disabled />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.destination')">
            <FormInput v-model="draft.destination" :maxlength="80" :disabled="disabled" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.vesselName')">
            <FormInput v-model="draft.vesselName" :maxlength="80" :disabled="disabled" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.order')">
            <FormInput :model-value="`${unitary?.requestNo} · ${unitary?.recipient}`" disabled />
          </BaseFormField>
        </template>
        <template v-else>
          <BaseFormField :label="t('dispatching.bon.bslNo')">
            <FormInput :model-value="initialData.documentRef || '-'" disabled />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.col.plannedDeparture')">
            <FormInput
              :model-value="formatDateTime(initialData.plannedDeparture ?? null)"
              disabled
            />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.order')">
            <FormInput :model-value="initialData.requestNo" disabled />
          </BaseFormField>
        </template>
      </div>
    </FormSection>

    <!-- « Lignes »: the product of the bon with its volumes and measures, one line as in the guide. -->
    <FormSection
      v-if="initialData.kind === 'unitary'"
      v-model:open="open.measures"
      :title="t('dispatching.bon.form.lines')"
      :summary="[`${formatNumber(Number(draft.pickedUp) || 0)} L`]"
    >
      <div class="xl:col-span-2 min-w-0 space-y-2" data-testid="bon-lines">
        <div class="overflow-x-auto rounded border border-border">
          <table class="w-full text-sm">
            <thead class="bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
              <tr>
                <th
                  v-for="column in lineColumns"
                  :key="column.sortKey"
                  class="px-3 py-2"
                  :class="column.align === 'right' ? 'text-right' : ''"
                >
                  {{ column.label }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              <tr v-for="row in lineRows" :key="row.article">
                <td class="px-3 py-2">{{ row.article }}</td>
                <td class="px-3 py-2">{{ row.product }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ row.toPickUp }}</td>
                <td class="px-3 py-2">
                  <FormInput
                    :model-value="draft.pickedUp"
                    type="number"
                    :min="0"
                    :disabled="disabled"
                    data-testid="bon-picked-up"
                    @update:model-value="draft.pickedUp = Number($event) || 0"
                  />
                </td>
                <td class="px-3 py-2">
                  <FormInput
                    :model-value="draft.volume15"
                    type="number"
                    :min="0"
                    :disabled="disabled"
                    data-testid="bon-volume15"
                    @update:model-value="draft.volume15 = Number($event) || 0"
                  />
                </td>
                <td class="px-3 py-2 text-right tabular-nums">{{ row.toDeliver }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ row.toInvoice }}</td>
                <td class="px-3 py-2 text-right tabular-nums">{{ row.shipped }}</td>
                <td class="px-3 py-2">{{ row.unit }}</td>
                <td class="px-3 py-2">
                  <FormInput
                    :model-value="draft.temperature"
                    type="number"
                    :step="0.1"
                    :disabled="disabled"
                    data-testid="bon-temperature"
                    @update:model-value="draft.temperature = number($event)"
                  />
                </td>
                <td class="px-3 py-2">
                  <FormInput
                    :model-value="draft.density"
                    type="number"
                    :step="0.001"
                    :disabled="disabled"
                    data-testid="bon-density"
                    @update:model-value="draft.density = number($event)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <PaginationBar
          :page="1"
          :total-pages="1"
          :total="lineRows.length"
          :limit="5"
          :page-size-options="[5, 10, 20]"
        />
      </div>
    </FormSection>

    <slot />
  </div>
</template>
