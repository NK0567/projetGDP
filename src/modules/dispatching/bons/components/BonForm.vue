<script lang="ts" setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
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
        <BaseFormField :label="t('dispatching.bon.tourId')">
          <FormInput
            :model-value="
              initialData.kind === 'tour' ? initialData.tourNo : t('dispatching.bon.noTourId')
            "
            disabled
          />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.depot')">
          <ReferenceLookup
            v-model="draft.depotSiteNo"
            reference-key="depotSites"
            :modal-title="t('dispatching.bon.depot')"
            detail-path="/fleet/sites"
            :disabled="disabled"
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
        <template v-if="initialData.kind === 'unitary'">
          <BaseFormField :label="t('dispatching.bon.docRef')">
            <FormInput v-model="draft.docRef" :maxlength="40" :disabled="disabled" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.customsRegime')">
            <FormInput v-model="draft.customsRegime" :maxlength="40" :disabled="disabled" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.bslNo')">
            <FormInput v-model="draft.bslNo" :maxlength="40" :disabled="disabled" />
          </BaseFormField>
          <BaseFormField :label="t('dispatching.bon.refClient')">
            <FormInput model-value="" disabled />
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
        <BaseFormField :label="t('dispatching.bon.createdOn')">
          <FormInput :model-value="formatDate(initialData.createdAt ?? null)" disabled />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.preparedBy')">
          <FormInput :model-value="initialData.createdBy ?? ''" disabled />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.bon.validatedBy')">
          <FormInput :model-value="initialData.validatedBy ?? ''" disabled />
        </BaseFormField>
      </div>
    </FormSection>

    <!-- « Lignes »: the product of the bon with its volumes and measures, one line as in the guide. -->
    <FormSection
      v-if="initialData.kind === 'unitary'"
      v-model:open="open.measures"
      :title="t('dispatching.bon.form.lines')"
      :summary="[`${formatNumber(Number(draft.pickedUp) || 0)} L`]"
    >
      <div class="xl:col-span-2 min-w-0 overflow-x-auto">
        <table class="w-full text-sm" data-testid="bon-lines">
          <thead class="text-xs text-muted-foreground">
            <tr class="border-b border-border">
              <th class="px-2 py-1.5 text-left font-medium">
                {{ t('dispatching.bon.line.article') }}
              </th>
              <th class="px-2 py-1.5 text-left font-medium">
                {{ t('dispatching.bon.line.product') }}
              </th>
              <th class="px-2 py-1.5 text-right font-medium">
                {{ t('dispatching.bon.line.toPickUp') }}
              </th>
              <th class="px-2 py-1.5 text-right font-medium">
                {{ t('dispatching.bon.line.pickedUp') }}
              </th>
              <th class="px-2 py-1.5 text-right font-medium">
                {{ t('dispatching.bon.line.volume15') }}
              </th>
              <th class="px-2 py-1.5 text-right font-medium">
                {{ t('dispatching.bon.line.toDeliver') }}
              </th>
              <th class="px-2 py-1.5 text-right font-medium">
                {{ t('dispatching.bon.line.toInvoice') }}
              </th>
              <th class="px-2 py-1.5 text-right font-medium">
                {{ t('dispatching.bon.line.shipped') }}
              </th>
              <th class="px-2 py-1.5 text-left font-medium">
                {{ t('dispatching.bon.line.unit') }}
              </th>
              <th class="px-2 py-1.5 text-right font-medium">
                {{ t('dispatching.bon.line.temperature') }}
              </th>
              <th class="px-2 py-1.5 text-right font-medium">
                {{ t('dispatching.bon.line.density') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr class="border-b border-border">
              <td class="px-2 py-1.5">{{ initialData.unitary?.productNo ?? '' }}</td>
              <td class="px-2 py-1.5">{{ initialData.products }}</td>
              <td class="px-2 py-1.5 text-right tabular-nums">
                {{ formatNumber(initialData.litres ?? 0) }}
              </td>
              <td class="px-2 py-1.5 w-32">
                <FormInput
                  :model-value="draft.pickedUp"
                  type="number"
                  :min="0"
                  :disabled="disabled"
                  data-testid="bon-picked-up"
                  @update:model-value="draft.pickedUp = Number($event) || 0"
                />
              </td>
              <td class="px-2 py-1.5 w-32">
                <FormInput
                  :model-value="draft.volume15"
                  type="number"
                  :min="0"
                  :disabled="disabled"
                  data-testid="bon-volume15"
                  @update:model-value="draft.volume15 = Number($event) || 0"
                />
              </td>
              <td class="px-2 py-1.5 text-right tabular-nums">
                {{ formatNumber(initialData.litres ?? 0) }}
              </td>
              <td class="px-2 py-1.5 text-right tabular-nums">0</td>
              <td class="px-2 py-1.5 text-right tabular-nums">0,00</td>
              <td class="px-2 py-1.5">{{ t('dispatching.bon.litre') }}</td>
              <td class="px-2 py-1.5 w-28">
                <FormInput
                  :model-value="draft.temperature"
                  type="number"
                  :step="0.1"
                  :disabled="disabled"
                  data-testid="bon-temperature"
                  @update:model-value="draft.temperature = number($event)"
                />
              </td>
              <td class="px-2 py-1.5 w-28">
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
        <p
          v-if="unitary?.densityMin != null && unitary?.densityMax != null"
          class="text-xs text-muted-foreground mt-2"
        >
          {{
            t('dispatching.bon.densityHint', {
              product: initialData.products,
              min: formatNumber(unitary.densityMin, 3),
              max: formatNumber(unitary.densityMax, 3)
            })
          }}
        </p>
      </div>
    </FormSection>

    <slot />
  </div>
</template>
