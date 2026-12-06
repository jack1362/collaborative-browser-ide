import { LuaFactory } from 'wasmoon'
import luaWasmUrl from 'wasmoon/dist/glue.wasm?url'
import type {
  LuaWorkerRequest,
  LuaWorkerResponse,
  RunResult,
} from '../types/execution'
import { createWorkerInputBridge } from '../runtime/runtimeInput'

function formatValue(value: unknown) {
  if (typeof value === 'string') return value
  if (value instanceof Error) return value.stack ?? value.message

  try {
    const serialized = JSON.stringify(value, null, 2)
    return serialized ?? String(value)
  } catch {
    return String(value)
  }
}

function sendMessage(message: LuaWorkerResponse) {
  self.postMessage(message)
}

const inputBridge = createWorkerInputBridge((requestId, prompt) => {
  sendMessage({ type: 'input-request', requestId, prompt })
})

const factoryPromise = (async () => {
  const factory = new LuaFactory(luaWasmUrl)
  await factory.getLuaModule()
  return factory
})()

factoryPromise
  .then(() => sendMessage({ type: 'ready' }))
  .catch((error: unknown) => {
    sendMessage({
      type: 'runtime-error',
      message: `Wasmoon could not start. Reload the page and try again.\n\n${formatValue(error)}`,
    })
  })

self.onmessage = async (event: MessageEvent<LuaWorkerRequest>) => {
  if (event.data.type === 'input-response') {
    inputBridge.respond(event.data.requestId, event.data.value)
    return
  }

  const { requestId, files, entryPath } = event.data
  const entryFile = files.find((file) => file.path === entryPath)

  if (!entryFile) {
    sendMessage({
      type: 'result',
      requestId,
      result: {
        output: `Lua entry file not found: ${entryPath}`,
        succeeded: false,
      },
    })
    return
  }

  const output: string[] = []
  let engine: Awaited<ReturnType<LuaFactory['createEngine']>> | null = null

  try {
    const factory = await factoryPromise
    engine = await factory.createEngine()
    engine.global.set('print', (...values: unknown[]) => {
      output.push(values.map(formatValue).join('\t'))
    })
    engine.global.set('__relay_input', async (rawPrompt: unknown = '') => {
      const prompt = String(rawPrompt ?? '')
      const value = await inputBridge.request(requestId, prompt)
      output.push(`${prompt}${value}`)
      return value
    })
    await engine.doString(`
function input(prompt)
  return __relay_input(prompt or ""):await()
end

io.read = function(...)
  return __relay_input(""):await()
end
`)

    await engine.doString(entryFile.content)

    const result: RunResult = {
      output: output.join('\n'),
      succeeded: true,
    }
    sendMessage({ type: 'result', requestId, result })
  } catch (error: unknown) {
    const result: RunResult = {
      output: [...output, formatValue(error)].filter(Boolean).join('\n'),
      succeeded: false,
    }
    sendMessage({ type: 'result', requestId, result })
  } finally {
    engine?.global.close()
  }
}
