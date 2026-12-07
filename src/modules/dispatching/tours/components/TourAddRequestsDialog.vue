<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Search, SlidersHorizontal } from '@lucide/vue'
import PaginationBar from '@/components/shared/PaginationBar.vue'
import { useOptionsStore } from '@/stores/optionsStore'
import { formatDate } from '@/utils/format'
import type { TourOptionsApi } from '../types/tour.types'

/**
 * « Ajouter une commande » (meeting of 7 December): a large window listing the orders waiting,
 * with a search and an advanced search, where the orders to add are ticked. Validating adds them
 * to the list of the tour.
 */
type RequestRow = TourOptionsApi['requests'][number]
const props = defineProps<{ open: boolean; requests: RequestRow[] }>()
const emit = defineEmits<{ confirm: [nos: string[]]; cancel: [] }>()

const { t } = useI18n()
const optionLabel = (key: string, code: string) => useOptionsStore().getOptionLabel(key, code)
const search = ref('')
const advanced = ref(false)
const recipient = ref('')
const point = ref('')
const product = ref('')
const minQuantity = ref('')
const status = ref('')
const ticked = ref<string[]>([])
const page = ref(1)
const limit = ref(5)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    search.value = ''
    advanced.value = false
    recipient.value = point.value = product.value = minQuantity.value = status.value = ''
    ticked.value = []
    page.value = 1
  }
)

const has = (value: string, needle: string) =>
  !needle.trim() || value.toLowerCase().includes(needle.trim().toLowerCase())
const filtered = computed(() =>
  props.requests.filter((request) => {
    const text = [request.no, request.recipientName, request.deliveryPointName, request.summary]
    if (search.value.trim() && !text.some((value) => has(value, search.value))) return false
    if (!advanced.value) return true
    const min = Number(minQuantity.value)
    return (
      has(request.recipientName, recipient.value) &&
      has(request.deliveryPointName, point.value) &&
      has(request.summary, product.value) &&
      (!status.value || request.status === status.value) &&
      (!minQuantity.value || request.quantityL >= min)
    )
  })
)
watch([search, recipient, point, product, minQuantity, status, limit], () => (page.value = 1))
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / limit.value)))
const paged = computed(() => {
  const current = Math.min(page.value, pages.value)
  return filtered.value.slice((current - 1) * limit.value, current * limit.value)
})
const toggle = (no: string, on: boolean) =>
  (ticked.value = on ? [...ticked.value, no] : ticked.value.filter((item) => item !== no))
</script>

<template>
  <ConfirmDialog
    :open="open"
    :title="t('dispatching.tour.addRequests')"
    :confirm-label="t('dispatching.tour.addRequestsConfirm')"
    :confirm-disabled="!ticked.length"
    panel-class="max-w-5xl"
    @confirm="emit('confirm', ticked)"
    @cancel="emit('cancel')"
  >
    <div class="space-y-3" data-testid="tour-add-requests">
      <div class="flex flex-wrap items-center gap-2">
        <label class="relative flex-1 min-w-[14rem]">
          <Search class="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
          <input
            v-model="search"
            type="search"
            class="w-full rounded border border-border bg-card py-2 pl-8 pr-3 text-sm"
            :placeholder="t('common.search')"
            data-testid="add-requests-search"
          />
        </label>
        <button
          type="button"
          class="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded hover:bg-accent"
          :class="advanced ? 'bg-accent' : ''"
          data-testid="add-requests-advanced"
          @click="advanced = !advanced"
        >
          <SlidersHorizontal class="w-4 h-4 text-primary" /> {{ t('dispatching.tour.advanced') }}
        </button>
      </div>
      <div v-if="advanced" class="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <BaseFormField :label="t('dispatching.tour.col.recipient')">
          <FormInput v-model="recipient" />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.col.deliveryPoint')">
          <FormInput v-model="point" />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.col.summary')">
          <FormInput v-model="product" />
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.col.status')">
          <select
            v-model="status"
            class="w-full rounded border border-border bg-card px-3 py-2 text-sm"
            data-testid="add-requests-status"
          >
            <option value="">{{ t('common.all') }}</option>
            <option value="pending">{{ optionLabel('deliveryRequestStatus', 'pending') }}</option>
            <option value="planned">{{ optionLabel('deliveryRequestStatus', 'planned') }}</option>
          </select>
        </BaseFormField>
        <BaseFormField :label="t('dispatching.tour.minQuantity')">
          <FormInput v-model="minQuantity" type="number" />
        </BaseFormField>
      </div>
      <p v-if="!filtered.length" class="text-sm text-muted-foreground py-3">
        {{ t('dispatching.tour.noRequestToAdd') }}
      </p>
      <div v-else class="overflow-x-auto rounded border border-border">
        <table class="w-full text-sm">
          <thead class="bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
            <tr>
              <th class="w-10 px-3 py-2"></th>
              <th class="px-3 py-2">{{ t('dispatching.tour.col.requestNo') }}</th>
              <th class="px-3 py-2">{{ t('dispatching.tour.col.desiredDate') }}</th>
              <th class="px-3 py-2">{{ t('dispatching.tour.col.recipient') }}</th>
              <th class="px-3 py-2">{{ t('dispatching.tour.col.deliveryPoint') }}</th>
              <th class="px-3 py-2">{{ t('dispatching.tour.col.summary') }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <tr v-for="request in paged" :key="request.no">
              <td class="px-3 py-2">
                <input
                  type="checkbox"
                  class="h-4 w-4 accent-primary cursor-pointer"
                  :checked="ticked.includes(request.no)"
                  :aria-label="request.no"
                  :data-testid="`add-request-${request.no}`"
                  @change="toggle(request.no, ($event.target as HTMLInputElement).checked)"
                />
              </td>
              <td class="px-3 py-2 text-primary font-medium">{{ request.no }}</td>
              <td class="px-3 py-2">
                {{ request.desiredDate ? formatDate(request.desiredDate) : '-' }}
              </td>
              <td class="px-3 py-2">{{ request.recipientName }}</td>
              <td class="px-3 py-2">{{ request.deliveryPointName }}</td>
              <td class="px-3 py-2">{{ request.summary }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationBar
        v-if="filtered.length"
        :page="page"
        :total-pages="pages"
        :total="filtered.length"
        :limit="limit"
        :page-size-options="[5, 10, 20]"
        @update:page="page = $event"
        @update:limit="limit = $event"
      />
    </div>
  </ConfirmDialog>
</template>
