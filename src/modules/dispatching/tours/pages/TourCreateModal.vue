<script lang="ts" setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useEntityCreate } from '@/composables/useEntityCreate'
import TourForm from '../components/TourForm.vue'
import { tourService } from '../services/tourService'
import type { TourApi } from '../types/tour.types'

const emit = defineEmits<{ close: []; created: [tour: TourApi] }>()

const { t } = useI18n()
const formRef = ref<InstanceType<typeof TourForm> | null>(null)

const { isSaving, saveError, validationErrors, createItem } = useEntityCreate({
  form: formRef,
  create: tourService.create,
  createErrorFallback: t('dispatching.tour.saveError'),
  onCreated: (tour) => {
    emit('created', tour)
    emit('close')
  }
})
</script>

<template>
  <CreateModalShell
    :title="t('dispatching.tour.new')"
    :banner-label="t('dispatching.tour.new')"
    :create-label="t('common.save')"
    :is-saving="isSaving"
    :create-disabled="!formRef?.isComplete"
    :save-error="saveError"
    @close="emit('close')"
    @create="createItem"
  >
    <template #form>
      <TourForm ref="formRef" is-new :validation-errors="validationErrors" />
    </template>
  </CreateModalShell>
</template>
