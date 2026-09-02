import type {
  JavaScriptWorkerRequest,
  JavaScriptWorkerResponse,
  RunResult,
} from '../types/execution'
import { createWorkerInputBridge } from '../runtime/runtimeInput'

type AsyncFunctionConstructor = new (
  ...arguments_: string[]
) => (...values: unknown[]) => Promise<unknown>

const AsyncFunction = Object.getPrototypeOf(
  async function () {
    return undefined
  },
).constructor as AsyncFunctionConstructor

function formatValue(value: unknown) {
  if (typeof value === 'string') return value
  if (typeof value === 'bigint') return `${value}n`
  if (value instanceof Error) return value.stack ?? value.message

  try {
    const serialized = JSON.stringify(value, null, 2)
    return serialized ?? String(value)
  } catch {
    return String(value)
  }
}

function sendMessage(message: JavaScriptWorkerResponse) {
  self.postMessage(message)
}

const inputBridge = createWorkerInputBridge((requestId, prompt) => {
  sendMessage({ type: 'input-request', requestId, prompt })
})

self.onmessage = async (event: MessageEvent<JavaScriptWorkerRequest>) => {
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
        output: `JavaScript entry file not found: ${entryPath}`,
        succeeded: false,
      },
    })
    return
  }

  const output: string[] = []
  const write = (...values: unknown[]) => {
    output.push(values.map(formatValue).join(' '))
  }
  const capturedConsole = {
    log: write,
    info: write,
    warn: write,
    error: write,
    debug: write,
  }
  const readInput = async (rawPrompt: unknown = '') => {
    const prompt = String(rawPrompt ?? '')
    const value = await inputBridge.request(requestId, prompt)
    output.push(`${prompt}${value}`)
    return value
  }

  try {
    const execute = new AsyncFunction(
      'console',
      'input',
      'readline',
      entryFile.content,
    )
    await execute(capturedConsole, readInput, readInput)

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
  }
}

sendMessage({ type: 'ready' })
