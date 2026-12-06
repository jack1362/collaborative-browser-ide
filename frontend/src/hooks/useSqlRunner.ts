import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  RunResult,
  RuntimeFile,
  RuntimeStatus,
  SqlTableSchema,
  SqlWorkerRequest,
  SqlWorkerResponse,
} from '../types/execution'

const EXECUTION_TIMEOUT_MS = 5_000

type PendingRun = {
  requestId: string
  resolve: (result: RunResult) => void
  timeoutId: number
}

export function useSqlRunner(enabled: boolean) {
  const workerRef = useRef<Worker | null>(null)
  const workerReadyRef = useRef(false)
  const pendingRunRef = useRef<PendingRun | null>(null)
  const [status, setStatus] = useState<RuntimeStatus>('loading')
  const [initializationError, setInitializationError] = useState<string | null>(
    null,
  )
  const [isRunning, setIsRunning] = useState(false)
  const [databaseSchema, setDatabaseSchema] = useState<SqlTableSchema[]>([])

  const startWorker = useCallback(() => {
    const worker = new Worker(
      new URL('../workers/sql.worker.ts', import.meta.url),
      { type: 'module', name: 'relay-sql-runtime' },
    )

    workerRef.current = worker
    workerReadyRef.current = false

    const failWorker = (message: string) => {
      if (workerRef.current !== worker) return

      workerReadyRef.current = false
      setStatus('error')
      setInitializationError(message)
      setIsRunning(false)

      const pendingRun = pendingRunRef.current
      if (!pendingRun) return

      window.clearTimeout(pendingRun.timeoutId)
      pendingRunRef.current = null
      pendingRun.resolve({ output: message, succeeded: false })
    }

    worker.onmessage = (event: MessageEvent<SqlWorkerResponse>) => {
      if (workerRef.current !== worker) return

      const message = event.data
      if (message.type === 'ready') {
        workerReadyRef.current = true
        setStatus('ready')
        setDatabaseSchema([])
        return
      }

      if (message.type === 'runtime-error') {
        failWorker(message.message)
        return
      }

      const pendingRun = pendingRunRef.current
      if (!pendingRun || pendingRun.requestId !== message.requestId) return

      window.clearTimeout(pendingRun.timeoutId)
      pendingRunRef.current = null
      setIsRunning(false)
      setDatabaseSchema(
        (currentSchema) => message.result.sqlSchema ?? currentSchema,
      )
      pendingRun.resolve(message.result)
    }

    worker.onerror = (event) => {
      event.preventDefault()
      failWorker(
        `The SQL worker stopped unexpectedly. Reload the page and try again.\n\n${event.message}`,
      )
    }
  }, [])

  useEffect(() => {
    if (enabled && !workerRef.current) startWorker()
  }, [enabled, startWorker])

  useEffect(() => {
    return () => {
      workerRef.current?.terminate()
      workerRef.current = null
      workerReadyRef.current = false

      const pendingRun = pendingRunRef.current
      if (pendingRun) window.clearTimeout(pendingRun.timeoutId)
      pendingRunRef.current = null
    }
  }, [])

  const terminateExecution = useCallback(
    (message: string) => {
      const pendingRun = pendingRunRef.current
      if (!pendingRun) return

      window.clearTimeout(pendingRun.timeoutId)
      pendingRunRef.current = null

      const worker = workerRef.current
      workerRef.current = null
      workerReadyRef.current = false
      worker?.terminate()

      setStatus('loading')
      setInitializationError(null)
      setIsRunning(false)
      pendingRun.resolve({ output: message, succeeded: false })

      startWorker()
    },
    [startWorker],
  )

  const execute = useCallback(
    (
      buildRequest: (requestId: string) => SqlWorkerRequest,
    ): Promise<RunResult> => {
      const worker = workerRef.current

      if (!worker || !workerReadyRef.current) {
        return Promise.resolve({
          output: 'SQLite is still loading. Wait for “SQLite ready” and try again.',
          succeeded: false,
        })
      }

      if (pendingRunRef.current) {
        return Promise.resolve({
          output: 'A SQL query is already running.',
          succeeded: false,
        })
      }

      const requestId = crypto.randomUUID()
      setIsRunning(true)

      return new Promise((resolve) => {
        const timeoutId = window.setTimeout(() => {
          terminateExecution(
            `Execution stopped after ${EXECUTION_TIMEOUT_MS / 1_000} seconds. SQLite is restarting.`,
          )
        }, EXECUTION_TIMEOUT_MS)

        pendingRunRef.current = { requestId, resolve, timeoutId }
        worker.postMessage(buildRequest(requestId))
      })
    },
    [terminateExecution],
  )

  const runSql = useCallback(
    (files: RuntimeFile[], entryPath: string) =>
      execute((requestId) => ({
        type: 'run-file',
        requestId,
        files,
        entryPath,
      })),
    [execute],
  )

  const resetSql = useCallback(
    () =>
      execute((requestId) => ({ type: 'reset-database', requestId })),
    [execute],
  )

  const previewSqlTable = useCallback(
    (tableName: string) =>
      execute((requestId) => ({
        type: 'preview-table',
        requestId,
        tableName,
      })),
    [execute],
  )

  const stopSql = useCallback(() => {
    terminateExecution('Execution stopped by the user. SQLite is restarting.')
  }, [terminateExecution])

  return {
    status,
    initializationError,
    isRunning,
    databaseSchema,
    previewSqlTable,
    runSql,
    resetSql,
    stopSql,
  }
}
