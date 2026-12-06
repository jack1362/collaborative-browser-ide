import { useCallback, useEffect, useRef, useState } from 'react'
import { RUNTIME_INPUT_MAX_CHARACTERS } from '../runtime/runtimeInput'
import type {
  PythonWorkerRequest,
  PythonWorkerResponse,
  RunResult,
  RuntimeInputRequest,
  RuntimeFile,
  RuntimeStatus,
} from '../types/execution'

const EXECUTION_TIMEOUT_MS = 5_000

type PendingRun = {
  requestId: string
  resolve: (result: RunResult) => void
  timeoutId: number | null
}

export function usePyodide() {
  const workerRef = useRef<Worker | null>(null)
  const workerReadyRef = useRef(false)
  const pendingRunRef = useRef<PendingRun | null>(null)
  const [status, setStatus] = useState<RuntimeStatus>('loading')
  const [initializationError, setInitializationError] = useState<string | null>(
    null,
  )
  const [isRunning, setIsRunning] = useState(false)
  const [inputRequest, setInputRequest] =
    useState<RuntimeInputRequest | null>(null)

  const startWorker = useCallback(() => {
    const worker = new Worker(
      new URL('../workers/python.worker.ts', import.meta.url),
      { type: 'module', name: 'relay-python-runtime' },
    )

    workerRef.current = worker
    workerReadyRef.current = false

    const failWorker = (message: string) => {
      if (workerRef.current !== worker) return

      workerReadyRef.current = false
      setStatus('error')
      setInitializationError(message)
      setIsRunning(false)
      setInputRequest(null)

      const pendingRun = pendingRunRef.current
      if (!pendingRun) return

      if (pendingRun.timeoutId !== null) {
        window.clearTimeout(pendingRun.timeoutId)
      }
      pendingRunRef.current = null
      pendingRun.resolve({ output: message, succeeded: false })
    }

    worker.onmessage = (event: MessageEvent<PythonWorkerResponse>) => {
      if (workerRef.current !== worker) return

      const message = event.data

      if (message.type === 'ready') {
        workerReadyRef.current = true
        setStatus('ready')
        return
      }

      if (message.type === 'runtime-error') {
        failWorker(message.message)
        return
      }

      const pendingRun = pendingRunRef.current
      if (!pendingRun || pendingRun.requestId !== message.requestId) return

      if (message.type === 'input-request') {
        if (pendingRun.timeoutId !== null) {
          window.clearTimeout(pendingRun.timeoutId)
          pendingRun.timeoutId = null
        }
        setInputRequest({
          requestId: message.requestId,
          prompt: message.prompt,
        })
        return
      }

      if (pendingRun.timeoutId !== null) {
        window.clearTimeout(pendingRun.timeoutId)
      }
      pendingRunRef.current = null
      setIsRunning(false)
      setInputRequest(null)
      pendingRun.resolve(message.result)
    }

    worker.onerror = (event) => {
      event.preventDefault()
      failWorker(
        `The Python worker stopped unexpectedly. Reload the page and try again.\n\n${event.message}`,
      )
    }
  }, [])

  useEffect(() => {
    startWorker()

    return () => {
      workerRef.current?.terminate()
      workerRef.current = null
      workerReadyRef.current = false

      const pendingRun = pendingRunRef.current
      if (pendingRun && pendingRun.timeoutId !== null) {
        window.clearTimeout(pendingRun.timeoutId)
      }
      pendingRunRef.current = null
    }
  }, [startWorker])

  const terminateExecution = useCallback(
    (message: string) => {
      const pendingRun = pendingRunRef.current
      if (!pendingRun) return

      if (pendingRun.timeoutId !== null) {
        window.clearTimeout(pendingRun.timeoutId)
      }
      pendingRunRef.current = null

      const worker = workerRef.current
      workerRef.current = null
      workerReadyRef.current = false
      worker?.terminate()

      setStatus('loading')
      setInitializationError(null)
      setIsRunning(false)
      setInputRequest(null)
      pendingRun.resolve({ output: message, succeeded: false })

      startWorker()
    },
    [startWorker],
  )

  const execute = useCallback(
    (
      buildRequest: (requestId: string) => PythonWorkerRequest,
    ): Promise<RunResult> => {
      const worker = workerRef.current

      if (!worker || !workerReadyRef.current) {
        return Promise.resolve({
          output:
            'Python is still loading. Wait for “Python ready” and try again.',
          succeeded: false,
        })
      }

      if (pendingRunRef.current) {
        return Promise.resolve({
          output: 'A Python program is already running.',
          succeeded: false,
        })
      }

      const requestId = crypto.randomUUID()
      setIsRunning(true)
      setInputRequest(null)

      return new Promise((resolve) => {
        const timeoutId = window.setTimeout(() => {
          terminateExecution(
            `Execution stopped after ${EXECUTION_TIMEOUT_MS / 1_000} seconds. The Python runtime is restarting.`,
          )
        }, EXECUTION_TIMEOUT_MS)

        pendingRunRef.current = {
          requestId,
          resolve,
          timeoutId,
        }

        worker.postMessage(buildRequest(requestId))
      })
    },
    [terminateExecution],
  )

  const runPython = useCallback(
    (files: RuntimeFile[], entryPath: string) =>
      execute((requestId) => ({
        type: 'run-file',
        requestId,
        files,
        entryPath,
      })),
    [execute],
  )

  const runTests = useCallback(
    (files: RuntimeFile[]) =>
      execute((requestId) => ({
        type: 'run-tests',
        requestId,
        files,
      })),
    [execute],
  )

  const stopPython = useCallback(() => {
    terminateExecution(
      'Execution stopped by the user. The Python runtime is restarting.',
    )
  }, [terminateExecution])

  const submitInput = useCallback(
    (value: string) => {
      const pendingRun = pendingRunRef.current
      if (
        !pendingRun ||
        inputRequest?.requestId !== pendingRun.requestId
      ) {
        return
      }

      workerRef.current?.postMessage({
        type: 'input-response',
        requestId: pendingRun.requestId,
        value,
      })

      setInputRequest(null)
      pendingRun.timeoutId = window.setTimeout(() => {
        terminateExecution(
          `Execution stopped after ${EXECUTION_TIMEOUT_MS / 1_000} seconds. The Python runtime is restarting.`,
        )
      }, EXECUTION_TIMEOUT_MS)
    },
    [inputRequest, terminateExecution],
  )

  return {
    status,
    initializationError,
    isRunning,
    inputRequest,
    inputMaxLength: RUNTIME_INPUT_MAX_CHARACTERS,
    runPython,
    runTests,
    submitInput,
    stopPython,
  }
}
