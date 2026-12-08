<script lang="ts" setup>
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Search } from '@lucide/vue'

/**
 * The search of a list: an input and, beside it, a magnifier that starts the search. Typing alone
 * changes nothing; the list is narrowed when the magnifier is clicked or Enter is pressed, and it
 * comes back in full as soon as the input is emptied.
 */
const props = defineProps<{ modelValue: string; testid?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const { t } = useI18n()
const draft = ref(props.modelValue)
watch(
  () => props.modelValue,
  (value) => (draft.value = value)
)
watch(draft, (value) => {
  if (!value) emit('update:modelValue', '')
})
const run = () => emit('update:modelValue', draft.value.trim())
</script>

<template>
  <div class="flex min-w-40 max-w-xs flex-1 items-center gap-1.5">
    <input
      v-model="draft"
      type="search"
      class="h-[34px] min-w-0 flex-1 rounded border border-border bg-card px-3 text-sm outline-none focus:border-primary"
      :placeholder="t('common.search')"
      :aria-label="t('common.search')"
      :data-testid="testid ? `${testid}-search` : undefined"
      @keydown.enter.prevent="run"
    />
    <button
      type="button"
      class="cursor-pointer flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded border border-border bg-card text-primary transition hover:bg-accent"
      :title="t('common.subList.runSearch')"
      :aria-label="t('common.subList.runSearch')"
      :data-testid="testid ? `${testid}-search-run` : undefined"
      @click="run"
    >
      <Search class="h-4 w-4" />
    </button>
  </div>
</template>
