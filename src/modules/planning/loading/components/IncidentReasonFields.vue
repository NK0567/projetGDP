<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { IncidentListsApi } from '../api/pickupApi'

/**
 * The reason of an incident: a type of reason, then a code of that type, and a comment. The
 * type of incident is not asked: it follows from the operation (cancelling, deviating).
 */
export interface IncidentReason {
  reasonTypeNo: string
  reasonCodeNo: string
  comment: string
}
const props = defineProps<{ lists: IncidentListsApi | null }>()
const reason = defineModel<IncidentReason>({ required: true })
const { t } = useI18n()

const inputClass = 'w-full h-9 px-2 text-sm border border-border rounded bg-background'
const codes = computed(() =>
  (props.lists?.reasonCodes ?? []).filter((code) => code.reasonTypeNo === reason.value.reasonTypeNo)
)
</script>

<template>
  <div class="space-y-3">
    <p v-if="!lists?.reasonTypes.length" class="text-sm text-warning">
      {{ t('planning.pickup.ops.noLists') }}
    </p>
    <BaseFormField :label="t('planning.pickup.ops.reasonType')" required>
      <select
        v-model="reason.reasonTypeNo"
        :class="inputClass"
        @change="reason.reasonCodeNo = ''"
      >
        <option value="" disabled>{{ t('planning.pickup.ops.pick') }}</option>
        <option v-for="item in lists?.reasonTypes ?? []" :key="item.no" :value="item.no">
          {{ item.name }}
        </option>
      </select>
    </BaseFormField>
    <BaseFormField :label="t('planning.pickup.ops.reasonCode')" required>
      <select v-model="reason.reasonCodeNo" :class="inputClass">
        <option value="" disabled>{{ t('planning.pickup.ops.pick') }}</option>
        <option v-for="item in codes" :key="item.no" :value="item.no">{{ item.name }}</option>
      </select>
    </BaseFormField>
    <BaseFormField :label="t('selfService.orders.comment')">
      <FormInput v-model="reason.comment" :maxlength="200" />
    </BaseFormField>
  </div>
</template>
