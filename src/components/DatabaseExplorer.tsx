import { useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Columns3,
  Database,
  Eye,
  Table2,
} from 'lucide-react'
import type { SqlTableSchema } from '../types/execution'

type DatabaseExplorerProps = {
  schema: SqlTableSchema[]
  isBusy: boolean
  onPreviewTable: (tableName: string) => void
}

export function DatabaseExplorer({
  schema,
  isBusy,
  onPreviewTable,
}: DatabaseExplorerProps) {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [expandedTables, setExpandedTables] = useState<Set<string>>(new Set())
  const [previewedTable, setPreviewedTable] = useState<string | null>(null)

  const toggleTable = (tableName: string) => {
    setExpandedTables((currentTables) => {
      const nextTables = new Set(currentTables)
      if (nextTables.has(tableName)) nextTables.delete(tableName)
      else nextTables.add(tableName)
      return nextTables
    })
  }

  const previewTable = (tableName: string) => {
    setPreviewedTable(tableName)
    onPreviewTable(tableName)
  }

  return (
    <section className="database-explorer" aria-label="Local SQLite database">
      <button
        className="database-explorer-header"
        type="button"
        aria-expanded={!isCollapsed}
        onClick={() => setIsCollapsed((collapsed) => !collapsed)}
      >
        {isCollapsed ? (
          <ChevronRight aria-hidden="true" />
        ) : (
          <ChevronDown aria-hidden="true" />
        )}
        <Database aria-hidden="true" />
        <span>Local Database</span>
        <span className="database-table-count">
          {schema.length} table{schema.length === 1 ? '' : 's'}
        </span>
      </button>

      {!isCollapsed && (
        <div className="database-schema">
          {schema.length === 0 ? (
            <p className="database-empty">Run SQL to create a table.</p>
          ) : (
            <ul className="database-table-list">
              {schema.map((table) => {
                const isExpanded = expandedTables.has(table.name)

                return (
                  <li key={table.name}>
                    <div className="database-table-row">
                      <button
                        className="database-table-button"
                        type="button"
                        title={`Show columns in ${table.name}`}
                        aria-expanded={isExpanded}
                        onClick={() => toggleTable(table.name)}
                      >
                        {isExpanded ? (
                          <ChevronDown aria-hidden="true" />
                        ) : (
                          <ChevronRight aria-hidden="true" />
                        )}
                        <Table2 aria-hidden="true" />
                        <span>{table.name}</span>
                      </button>
                      <button
                        className={`database-preview-button ${previewedTable === table.name ? 'database-preview-button--active' : ''}`}
                        type="button"
                        title={`View up to 100 rows from ${table.name} in Results`}
                        disabled={isBusy}
                        onClick={() => previewTable(table.name)}
                      >
                        <Eye aria-hidden="true" />
                        Rows
                      </button>
                    </div>

                    {isExpanded && (
                      <ul className="database-column-list">
                        {table.columns.map((column) => (
                          <li key={column.name} title={column.notNull ? 'NOT NULL' : undefined}>
                            <Columns3 aria-hidden="true" />
                            <span className="database-column-name">
                              {column.name}
                            </span>
                            {column.primaryKey && (
                              <span className="database-column-key">PK</span>
                            )}
                            <span className="database-column-type">
                              {column.dataType}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
