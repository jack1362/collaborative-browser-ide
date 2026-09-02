import { useCallback, useEffect, useRef, useState } from 'react'
import { RUNTIME_INPUT_MAX_CHARACTERS } from '../runtime/runtimeInput'
import type {
  RunResult,
  InteractiveWorkerResponse,
  RuntimeFile,
  RuntimeInputRequest,
  RuntimeStatus,
} from '../types/execution'

const EXECUTION_TIMEOUT_MS = 5_000

type PendingRun = {
  requestId: string
  resolve: (result: RunResult) => void
  timeoutId: number | null
}

type InteractiveRunnerOptions = {
  enabled: boolean
  language: string
  createWorker: () => Worker
}

export function useInteractiveWorkerRunner({
  enabled,
  language,
  createWorker,
}: InteractiveRunnerOptions) {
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

  const timeoutMessage = `${language} execution stopped after ${EXECUTION_TIMEOUT_MS / 1_000} seconds. The runtime is restarting.`

  const startWorker = useCallback(() => {
    const worker = createWorker()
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

    worker.onmessage = (event: MessageEvent<InteractiveWorkerResponse>) => {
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
        `The ${language} worker stopped unexpectedly. Reload the page and try again.\n\n${event.message}`,
      )
    }
  }, [createWorker, language])

  useEffect(() => {
    if (enabled && !workerRef.current) startWorker()
  }, [enabled, startWorker])

  useEffect(() => {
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
  }, [])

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

  const run = useCallback(
    (files: RuntimeFile[], entryPath: string): Promise<RunResult> => {
      const worker = workerRef.current

      if (!worker || !workerReadyRef.current) {
        return Promise.resolve({
          output: `${language} is still loading. Wait for “${language} ready” and try again.`,
          succeeded: false,
        })
      }

      if (pendingRunRef.current) {
        return Promise.resolve({
          output: `A ${language} program is already running.`,
          succeeded: false,
        })
      }

      const requestId = crypto.randomUUID()
      setIsRunning(true)
      setInputRequest(null)

      return new Promise((resolve) => {
        const timeoutId = window.setTimeout(() => {
          terminateExecution(timeoutMessage)
        }, EXECUTION_TIMEOUT_MS)

        pendingRunRef.current = {
          requestId,
          resolve,
          timeoutId,
        }
        worker.postMessage({
          type: 'run-file',
          requestId,
          files,
          entryPath,
        })
      })
    },
    [language, terminateExecution, timeoutMessage],
  )

  const stop = useCallback(() => {
    terminateExecution(
      `Execution stopped by the user. The ${language} runtime is restarting.`,
    )
  }, [language, terminateExecution])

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
        terminateExecution(timeoutMessage)
      }, EXECUTION_TIMEOUT_MS)
    },
    [inputRequest, terminateExecution, timeoutMessage],
  )

  return {
    status,
    initializationError,
    isRunning,
    inputRequest,
    inputMaxLength: RUNTIME_INPUT_MAX_CHARACTERS,
    run,
    stop,
    submitInput,
  }
}
