import initSqlJs from 'sql.js'
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import type {
  RunResult,
  SqlCellValue,
  SqlTableSchema,
  SqlWorkerRequest,
  SqlWorkerResponse,
} from '../types/execution'

function formatError(error: unknown) {
  if (error instanceof Error) return error.stack ?? error.message
  return String(error)
}

function normalizeCell(value: unknown): SqlCellValue {
  if (value === null || typeof value === 'string' || typeof value === 'number') {
    return value
  }

  if (value instanceof Uint8Array) {
    return `0x${Array.from(value, (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')}`
  }

  return String(value)
}

function sendMessage(message: SqlWorkerResponse) {
  self.postMessage(message)
}

function quoteIdentifier(identifier: string) {
  return `"${identifier.replaceAll('"', '""')}"`
}

function readDatabaseSchema(database: SqlDatabase): SqlTableSchema[] {
  const tableResult = database.exec(`
    SELECT name
    FROM sqlite_schema
    WHERE type = 'table'
      AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `)[0]

  if (!tableResult) return []

  return tableResult.values.map((row) => {
    const tableName = String(row[0])
    const columnResult = database.exec(
      `PRAGMA table_info(${quoteIdentifier(tableName)})`,
    )[0]

    return {
      name: tableName,
      columns: (columnResult?.values ?? []).map((column) => ({
        name: String(column[1]),
        dataType: String(column[2] || 'ANY'),
        notNull: Number(column[3]) === 1,
        primaryKey: Number(column[5]) > 0,
      })),
    }
  })
}

const sqlitePromise = initSqlJs({
  locateFile: () => sqlWasmUrl,
})

type SqlDatabase = InstanceType<
  Awaited<typeof sqlitePromise>['Database']
>

let database: SqlDatabase | null = null

sqlitePromise
  .then((SQL) => {
    database = new SQL.Database()
    sendMessage({ type: 'ready' })
  })
  .catch((error: unknown) => {
    sendMessage({
      type: 'runtime-error',
      message: `SQLite could not start. Reload the page and try again.\n\n${formatError(error)}`,
    })
  })

self.onmessage = async (event: MessageEvent<SqlWorkerRequest>) => {
  const { requestId } = event.data

  try {
    const SQL = await sqlitePromise

    if (event.data.type === 'reset-database') {
      database?.close()
      database = new SQL.Database()
      sendMessage({
        type: 'result',
        requestId,
        result: {
          output: 'SQLite database reset. All tables and rows were removed.',
          succeeded: true,
          sqlResults: [],
          sqlSchema: [],
        },
      })
      return
    }

    database ??= new SQL.Database()

    if (event.data.type === 'preview-table') {
      const { tableName } = event.data
      const tableExists = readDatabaseSchema(database).some(
        (table) => table.name === tableName,
      )

      if (!tableExists) {
        throw new Error(`Table no longer exists: ${tableName}`)
      }

      const statement = database.prepare(
        `SELECT * FROM ${quoteIdentifier(tableName)} LIMIT 100`,
      )
      const columns = statement.getColumnNames()
      const rows: SqlCellValue[][] = []

      try {
        while (statement.step()) {
          rows.push(statement.get().map(normalizeCell))
        }
      } finally {
        statement.free()
      }

      const sqlResults = [
        {
          columns,
          rows,
        },
      ]
      const rowCount = sqlResults.reduce(
        (total, result) => total + result.rows.length,
        0,
      )

      sendMessage({
        type: 'result',
        requestId,
        result: {
          output: `Showing ${rowCount} row${rowCount === 1 ? '' : 's'} from ${tableName}. Previews are limited to 100 rows.`,
          succeeded: true,
          sqlResults,
          sqlSchema: readDatabaseSchema(database),
        },
      })
      return
    }

    const { files, entryPath } = event.data
    const entryFile = files.find((file) => file.path === entryPath)

    if (!entryFile) {
      sendMessage({
        type: 'result',
        requestId,
        result: {
          output: `SQL entry file not found: ${entryPath}`,
          succeeded: false,
        },
      })
      return
    }

    const queryResults = database.exec(entryFile.content)
    const sqlResults = queryResults.map((result) => ({
      columns: result.columns,
      rows: result.values.map((row) => row.map(normalizeCell)),
    }))
    const rowCount = sqlResults.reduce(
      (total, result) => total + result.rows.length,
      0,
    )

    const runResult: RunResult = {
      output:
        sqlResults.length > 0
          ? `Query completed. ${rowCount} row${rowCount === 1 ? '' : 's'} returned.`
          : 'SQL completed successfully. No rows returned.',
      succeeded: true,
      sqlResults,
      sqlSchema: readDatabaseSchema(database),
    }
    sendMessage({ type: 'result', requestId, result: runResult })
  } catch (error: unknown) {
    sendMessage({
      type: 'result',
      requestId,
      result: {
        output: formatError(error),
        succeeded: false,
        sqlSchema: database ? readDatabaseSchema(database) : [],
      },
    })
  }
}
