import { useInteractiveWorkerRunner } from './useInteractiveWorkerRunner'

function createTypeScriptWorker() {
  return new Worker(
    new URL('../workers/typescript.worker.ts', import.meta.url),
    { type: 'module', name: 'relay-typescript-runtime' },
  )
}

export function useTypeScriptRunner(enabled: boolean) {
  const runner = useInteractiveWorkerRunner({
    enabled,
    language: 'TypeScript',
    createWorker: createTypeScriptWorker,
  })

  return {
    status: runner.status,
    initializationError: runner.initializationError,
    isRunning: runner.isRunning,
    inputRequest: runner.inputRequest,
    inputMaxLength: runner.inputMaxLength,
    runTypeScript: runner.run,
    stopTypeScript: runner.stop,
    submitInput: runner.submitInput,
  }
}
