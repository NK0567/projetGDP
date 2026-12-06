<script lang="ts" setup>
import { computed, onMounted, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePermissions } from '@/composables/usePermissions'
import { useUnsavedChangesRouteGuard } from '@/composables/useUnsavedChangesRouteGuard'
import { formatDateTime } from '@/utils/format'
import {
  DISPATCHING_SETTING_FIELDS,
  DISPATCHING_SETTINGS_SECTIONS,
  dispatchingSettingsIssues,
  type DispatchingSettings,
  type DispatchingSettingsSection
} from '../domain/dispatchingSettings'
import { useDispatchingSettingsStore } from '../stores/dispatchingSettingsStore'

const { t } = useI18n()
const store = useDispatchingSettingsStore()
const { canUpdate } = usePermissions('DISPATCHSETTINGS')

const dirtySections = reactive(new Set<DispatchingSettingsSection>())
useUnsavedChangesRouteGuard(computed(() => dirtySections.size > 0))

function setDirty(section: DispatchingSettingsSection, dirty: boolean) {
  if (dirty) dirtySections.add(section)
  else dirtySections.delete(section)
}

const saveSection = (section: DispatchingSettingsSection) => (values: Record<string, unknown>) =>
  store.saveSection(section, values as unknown as DispatchingSettings[DispatchingSettingsSection])

const validate = (section: DispatchingSettingsSection) => (values: Record<string, unknown>) =>
  dispatchingSettingsIssues(section, values)

const sectionValues = (section: DispatchingSettingsSection) =>
  (store.settings?.[section] ?? {}) as unknown as Record<string, unknown>

onMounted(() => void store.fetchSettings())
</script>

<template>
  <div class="px-2 py-4 space-y-4 max-w-6xl">
    <header>
      <h1 class="text-xl font-semibold text-card-foreground">
        {{ t('dispatching.settings.title') }}
      </h1>
      <p class="text-sm text-muted-foreground">{{ t('dispatching.settings.subtitle') }}</p>
      <p v-if="store.settings" class="text-xs text-muted-foreground mt-1">
        {{
          t('dispatching.settings.lastModified', {
            date: formatDateTime(store.settings.modifiedAt),
            user: store.settings.modifiedBy
          })
        }}
      </p>
    </header>

    <FormAlerts :error="store.saveError ?? store.error" @clear:error="store.saveError = null" />

    <LoadingSpinner v-if="store.loading" :text="t('common.loading')" />

    <template v-else-if="store.settings">
      <SettingsSectionCard
        v-for="section in DISPATCHING_SETTINGS_SECTIONS"
        :key="section"
        label-prefix="dispatching.settings"
        :section="section"
        :fields="DISPATCHING_SETTING_FIELDS[section]"
        :validate="validate(section)"
        :values="sectionValues(section)"
        :can-edit="canUpdate"
        :saving="store.savingSection === section"
        :save="saveSection(section)"
        @update:dirty="setDirty(section, $event)"
      />
      <p class="text-sm text-muted-foreground">{{ t('dispatching.settings.elsewhere') }}</p>
    </template>
  </div>
</template>
