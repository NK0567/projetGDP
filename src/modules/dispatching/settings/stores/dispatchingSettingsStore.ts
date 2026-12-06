import { ref } from 'vue'
import { defineStore } from 'pinia'
import i18n from '@/core/i18n'
import { apiErrorMessage } from '@/core/api/apiError'
import { dispatchingSettingsApi, type DispatchingSettingsApi } from '../api/dispatchingSettingsApi'
import type { DispatchingSettings, DispatchingSettingsSection } from '../domain/dispatchingSettings'

/** A single record, edited one section at a time. */
export const useDispatchingSettingsStore = defineStore('dispatching-settings', () => {
  const settings = ref<DispatchingSettingsApi | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const savingSection = ref<DispatchingSettingsSection | null>(null)
  const saveError = ref<string | null>(null)

  async function fetchSettings() {
    loading.value = true
    error.value = null
    try {
      settings.value = (await dispatchingSettingsApi.get()).data.data
    } catch (cause) {
      error.value = apiErrorMessage(cause, i18n.global.t('dispatching.settings.loadError'))
    } finally {
      loading.value = false
    }
  }

  async function saveSection<S extends DispatchingSettingsSection>(
    section: S,
    values: DispatchingSettings[S]
  ): Promise<boolean> {
    savingSection.value = section
    saveError.value = null
    try {
      settings.value = (await dispatchingSettingsApi.updateSection(section, values)).data.data
      return true
    } catch (cause) {
      saveError.value = apiErrorMessage(cause, i18n.global.t('dispatching.settings.saveError'))
      return false
    } finally {
      savingSection.value = null
    }
  }

  return { settings, loading, error, savingSection, saveError, fetchSettings, saveSection }
})
