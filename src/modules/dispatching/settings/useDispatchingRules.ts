import { ref } from 'vue'
import {
  DEFAULT_DISPATCHING_SETTINGS,
  type DispatchingSettings
} from './domain/dispatchingSettings'
import { dispatchingSettingsApi } from './api/dispatchingSettingsApi'

/** The rules every dispatching screen reads; the defaults apply until the answer comes. */
export function useDispatchingRules() {
  const rules = ref<DispatchingSettings>(structuredClone(DEFAULT_DISPATCHING_SETTINGS))
  async function load() {
    try {
      rules.value = (await dispatchingSettingsApi.rules()).data.data
    } catch {
      // The defaults stay: a screen never blocks on its settings.
    }
  }
  return { rules, load }
}
