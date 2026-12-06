import { useCallback } from 'react'
import type { RuntimeFile } from '../types/execution'
import type { LanguageId } from '../types/language'
import { useJavaScriptRunner } from './useJavaScriptRunner'
import { useLuaRunner } from './useLuaRunner'
import { usePyodide } from './usePyodide'
import { useSqlRunner } from './useSqlRunner'
import { useTypeScriptRunner } from './useTypeScriptRunner'

export function useCodeRunner(activeLanguage: LanguageId) {
  const python = usePyodide()
  const javascript = useJavaScriptRunner(activeLanguage === 'javascript')
  const typescript = useTypeScriptRunner(activeLanguage === 'typescript')
  const lua = useLuaRunner(activeLanguage === 'lua')
  const sql = useSqlRunner(activeLanguage === 'sql')
  const activeRunner =
    activeLanguage === 'python'
      ? python
      : activeLanguage === 'javascript'
        ? javascript
        : activeLanguage === 'typescript'
          ? typescript
          : activeLanguage === 'lua'
            ? lua
            : sql
  const runningLanguage: LanguageId | null = python.isRunning
    ? 'python'
    : javascript.isRunning
      ? 'javascript'
      : typescript.isRunning
        ? 'typescript'
        : lua.isRunning
          ? 'lua'
          : sql.isRunning
            ? 'sql'
            : null
  const interactiveRunner =
    runningLanguage === 'python'
      ? python
      : runningLanguage === 'javascript'
        ? javascript
        : runningLanguage === 'typescript'
          ? typescript
          : runningLanguage === 'lua'
            ? lua
            : null

  const runFile = useCallback(
    (language: LanguageId, files: RuntimeFile[], entryPath: string) => {
      if (language === 'python') return python.runPython(files, entryPath)
      if (language === 'javascript') {
        return javascript.runJavaScript(files, entryPath)
      }
      if (language === 'typescript') {
        return typescript.runTypeScript(files, entryPath)
      }
      if (language === 'lua') return lua.runLua(files, entryPath)
      return sql.runSql(files, entryPath)
    },
    [javascript, lua, python, sql, typescript],
  )

  const stopExecution = useCallback(() => {
    if (python.isRunning) python.stopPython()
    if (javascript.isRunning) javascript.stopJavaScript()
    if (typescript.isRunning) typescript.stopTypeScript()
    if (lua.isRunning) lua.stopLua()
    if (sql.isRunning) sql.stopSql()
  }, [javascript, lua, python, sql, typescript])

  const submitInput = useCallback(
    (value: string) => interactiveRunner?.submitInput(value),
    [interactiveRunner],
  )

  return {
    status: activeRunner.status,
    initializationError: activeRunner.initializationError,
    isRunning: runningLanguage !== null,
    inputRequest: interactiveRunner?.inputRequest ?? null,
    inputMaxLength: interactiveRunner?.inputMaxLength ?? python.inputMaxLength,
    runningLanguage,
    runFile,
    runPythonTests: python.runTests,
    sqlDatabaseSchema: sql.databaseSchema,
    previewSqlTable: sql.previewSqlTable,
    resetSqlDatabase: sql.resetSql,
    submitInput,
    stopExecution,
  }
}
