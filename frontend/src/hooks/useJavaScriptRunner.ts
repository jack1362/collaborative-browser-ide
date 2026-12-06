import { useInteractiveWorkerRunner } from './useInteractiveWorkerRunner'

function createJavaScriptWorker() {
  return new Worker(
    new URL('../workers/javascript.worker.ts', import.meta.url),
    { type: 'module', name: 'relay-javascript-runtime' },
  )
}

export function useJavaScriptRunner(enabled: boolean) {
  const runner = useInteractiveWorkerRunner({
    enabled,
    language: 'JavaScript',
    createWorker: createJavaScriptWorker,
  })

  return {
    status: runner.status,
    initializationError: runner.initializationError,
    isRunning: runner.isRunning,
    inputRequest: runner.inputRequest,
    inputMaxLength: runner.inputMaxLength,
    runJavaScript: runner.run,
    stopJavaScript: runner.stop,
    submitInput: runner.submitInput,
  }
}
