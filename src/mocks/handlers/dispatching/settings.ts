import {
  DEFAULT_DISPATCHING_SETTINGS,
  DISPATCHING_SETTING_FIELDS,
  DISPATCHING_SETTINGS_SECTIONS,
  dispatchingSettingsIssues,
  isDispatchingSettingsSection,
  type DispatchingSettings
} from '@/modules/dispatching/settings/domain/dispatchingSettings'
import type { DispatchingSettingsApi } from '@/modules/dispatching/settings/api/dispatchingSettingsApi'
import type { MockDatabase } from '../../db/database'
import { DISPATCHING_SETTINGS_NO } from '../../fixtures/dispatching/settings'
import { readBody, routeParam, stampModified } from '../../http/crudResource'
import { notFound, unprocessable } from '../../http/errors'
import { ok } from '../../http/responses'
import type { MockRouter } from '../../http/router'
import { readSettingField, settingFieldError } from '../../http/settings'

/** The record read with its defaults, so a record saved before a field existed still reads. */
export function dispatchingSettings(db: MockDatabase): DispatchingSettings {
  const row = db.dispatchingSettings.findOrFail(
    DISPATCHING_SETTINGS_NO
  ) as Partial<DispatchingSettings>
  const defaults = structuredClone(DEFAULT_DISPATCHING_SETTINGS)
  return {
    measures: { ...defaults.measures, ...(row.measures ?? {}) },
    deviation: { ...defaults.deviation, ...(row.deviation ?? {}) }
  }
}

export function registerDispatchingSettingsHandlers(router: MockRouter, db: MockDatabase): void {
  const toApi = (): DispatchingSettingsApi => {
    const stored = db.dispatchingSettings.findOrFail(DISPATCHING_SETTINGS_NO)
    return {
      ...dispatchingSettings(db),
      modifiedAt: stored.modifiedAt,
      modifiedBy: stored.modifiedBy
    }
  }

  router.get('/dispatching/settings', { feature: 'DISPATCHSETTINGS', action: 'read' }, () =>
    ok(toApi())
  )

  // Any signed-in user: the bon and deviation screens adapt to it.
  router.get('/dispatching/settings/rules', {}, () => ok(dispatchingSettings(db)))

  router.put(
    '/dispatching/settings/:section',
    { feature: 'DISPATCHSETTINGS', action: 'update' },
    (request) => {
      const section = routeParam(request, 'section')
      if (!isDispatchingSettingsSection(section)) {
        throw notFound({
          fr: 'Section de paramètres inconnue.',
          en: 'Unknown settings section.'
        })
      }
      // A field left out keeps its value: a screen sends only the fields it knows.
      const body = {
        ...(dispatchingSettings(db)[section] as unknown as Record<string, unknown>),
        ...readBody(request)
      }
      const values = Object.fromEntries(
        DISPATCHING_SETTING_FIELDS[section].map((field) => [
          field.key,
          readSettingField(body, field)
        ])
      )
      const [issue] = dispatchingSettingsIssues(section, values)
      if (issue?.code === 'minAboveMax')
        throw unprocessable({
          fr: 'La température maximale doit être supérieure à la minimale.',
          en: 'The maximum temperature must be above the minimum.'
        })
      if (issue?.code === 'noDestination')
        throw unprocessable({
          fr: 'Gardez au moins une destination : une commande en attente ou le retour au dépôt.',
          en: 'Keep at least one destination: a pending order or the return to the depot.'
        })
      if (issue) throw settingFieldError(issue)
      db.dispatchingSettings.update(DISPATCHING_SETTINGS_NO, {
        [section]: values,
        ...stampModified(request)
      })
      return ok(toApi())
    }
  )
}

export { DISPATCHING_SETTINGS_SECTIONS }
