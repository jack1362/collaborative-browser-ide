import { useInteractiveWorkerRunner } from './useInteractiveWorkerRunner'

function createLuaWorker() {
  return new Worker(new URL('../workers/lua.worker.ts', import.meta.url), {
    type: 'module',
    name: 'relay-lua-runtime',
  })
}

export function useLuaRunner(enabled: boolean) {
  const runner = useInteractiveWorkerRunner({
    enabled,
    language: 'Lua',
    createWorker: createLuaWorker,
  })

  return {
    status: runner.status,
    initializationError: runner.initializationError,
    isRunning: runner.isRunning,
    inputRequest: runner.inputRequest,
    inputMaxLength: runner.inputMaxLength,
    runLua: runner.run,
    stopLua: runner.stop,
    submitInput: runner.submitInput,
  }
}
