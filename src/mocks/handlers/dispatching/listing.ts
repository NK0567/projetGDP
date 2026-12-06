import type { MockRouter } from '../../http/router'
import { readBody } from '../../http/crudResource'
import { buildWorkbook, readExportColumns, type ExportCell } from '../../http/exportXlsx'
import { applyListQuery, filterAndSort } from '../../http/listQuery'
import { file, paginated } from '../../http/responses'
import { optionLabel } from '../../fixtures/options'
import type { MockRequest } from '../../http/types'

/** The standard list and export endpoints of a computed resource whose card route is its own. */
export function registerListAndExport<Api extends { no: string }>(
  router: MockRouter,
  options: {
    basePath: string
    feature: string
    rows: (request: MockRequest) => Api[]
    searchColumns: string[]
    optionFields?: Record<string, string>
  }
): void {
  const { basePath, feature, rows, searchColumns, optionFields = {} } = options
  router.get(basePath, { feature, action: 'read' }, (request) =>
    paginated(applyListQuery(rows(request), request.query, { searchColumns }))
  )
  router.post(`${basePath}/export`, { feature, action: 'export' }, async (request) => {
    const body = readBody(request)
    const columns = readExportColumns(body.columns)
    const lines = filterAndSort(rows(request), body, { searchColumns }).map((row) =>
      columns.map((column): ExportCell => {
        const value = (row as Record<string, unknown>)[column.field]
        if (value == null || value === '') return null
        const set = optionFields[column.field]
        if (set) return optionLabel(request.language, set, value)
        if (typeof value === 'number' || typeof value === 'string') return value
        return Array.isArray(value) ? value.length : String(value)
      })
    )
    const baseName = (basePath.split('/').pop() ?? 'export') as string
    return file(await buildWorkbook(columns, lines), `${baseName}.xlsx`)
  })
}
