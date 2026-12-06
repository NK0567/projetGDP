<script lang="ts" setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePermissions } from '@/composables/usePermissions'
import { useUnsavedChangesRouteGuard } from '@/composables/useUnsavedChangesRouteGuard'
import { formatDateTime } from '@/utils/format'
import {
  PLANNING_SETTING_FIELDS,
  PLANNING_SETTINGS_SECTIONS,
  planningSettingsIssues,
  type PlanningSettings,
  type PlanningSettingsSection
} from '../domain/planningSettings'
import { usePlanningSettingsStore } from '../stores/planningSettingsStore'
import {
  DISPATCHING_SETTING_FIELDS,
  DISPATCHING_SETTINGS_SECTIONS,
  dispatchingSettingsIssues,
  type DispatchingSettings,
  type DispatchingSettingsSection
} from '@/modules/dispatching/settings/domain/dispatchingSettings'
import { useDispatchingSettingsStore } from '@/modules/dispatching/settings/stores/dispatchingSettingsStore'
import IncidentListsEditor from '../components/IncidentListsEditor.vue'
import UserPerimetersEditor from '../components/UserPerimetersEditor.vue'

const { t } = useI18n()
const store = usePlanningSettingsStore()
const { canUpdate } = usePermissions('PLANNINGSETTINGS')

/* The measure limits and the delivery deviation of Dispatching are set here, with the other
 * settings of the logistics chain, instead of on a page of their own. */
const dispatchingStore = useDispatchingSettingsStore()
const { canUpdate: canUpdateDispatching } = usePermissions('DISPATCHSETTINGS')
const dirtyDispatching = reactive(new Set<DispatchingSettingsSection>())
function setDispatchingDirty(section: DispatchingSettingsSection, dirty: boolean) {
  if (dirty) dirtyDispatching.add(section)
  else dirtyDispatching.delete(section)
}
const saveDispatching =
  (section: DispatchingSettingsSection) => (values: Record<string, unknown>) =>
    dispatchingStore.saveSection(
      section,
      values as unknown as DispatchingSettings[DispatchingSettingsSection]
    )
const validateDispatching =
  (section: DispatchingSettingsSection) => (values: Record<string, unknown>) =>
    dispatchingSettingsIssues(section, values)
const dispatchingValues = (section: DispatchingSettingsSection) =>
  (dispatchingStore.settings?.[section] ?? {}) as unknown as Record<string, unknown>

const dirtySections = reactive(new Set<PlanningSettingsSection>())
const incidentsDirty = ref(false)
useUnsavedChangesRouteGuard(
  computed(() => dirtySections.size > 0 || incidentsDirty.value || dirtyDispatching.size > 0)
)

function setDirty(section: PlanningSettingsSection, dirty: boolean) {
  if (dirty) dirtySections.add(section)
  else dirtySections.delete(section)
}

function saveSection(section: PlanningSettingsSection) {
  return (values: Record<string, unknown>) =>
    store.saveSection(section, values as unknown as PlanningSettings[PlanningSettingsSection])
}

function validate(section: PlanningSettingsSection) {
  return (values: Record<string, unknown>) => planningSettingsIssues(section, values)
}

function sectionValues(section: PlanningSettingsSection): Record<string, unknown> {
  return (store.settings?.[section] ?? {}) as unknown as Record<string, unknown>
}

onMounted(() => {
  void store.fetchSettings()
  void dispatchingStore.fetchSettings()
})
</script>

<template>
  <div class="px-2 py-4 space-y-4 max-w-6xl">
    <header>
      <h1 class="text-xl font-semibold text-card-foreground">
        {{ t('planning.settings.title') }}
      </h1>
      <p class="text-sm text-muted-foreground">{{ t('planning.settings.subtitle') }}</p>
      <p v-if="store.settings" class="text-xs text-muted-foreground mt-1">
        {{
          t('planning.settings.lastModified', {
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
        v-for="section in PLANNING_SETTINGS_SECTIONS"
        :key="section"
        label-prefix="planning.settings"
        :section="section"
        :fields="PLANNING_SETTING_FIELDS[section]"
        :validate="validate(section)"
        :values="sectionValues(section)"
        :can-edit="canUpdate"
        :saving="store.savingSection === section"
        :save="saveSection(section)"
        @update:dirty="setDirty(section, $event)"
      />
      <SettingsSectionCard
        v-for="section in DISPATCHING_SETTINGS_SECTIONS"
        :key="`dispatching-${section}`"
        label-prefix="dispatching.settings"
        :section="section"
        :fields="DISPATCHING_SETTING_FIELDS[section]"
        :validate="validateDispatching(section)"
        :values="dispatchingValues(section)"
        :can-edit="canUpdateDispatching"
        :saving="dispatchingStore.savingSection === section"
        :save="saveDispatching(section)"
        @update:dirty="setDispatchingDirty(section, $event)"
      />
      <IncidentListsEditor
        :lists="store.settings.incidents"
        :can-edit="canUpdate"
        :saving="store.savingIncidents"
        :save="store.saveIncidents"
        @update:dirty="incidentsDirty = $event"
      />
      <UserPerimetersEditor :can-edit="canUpdate" />
    </template>
  </div>
</template>
