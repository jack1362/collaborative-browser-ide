import * as ts from 'typescript'
import type {
  RunResult,
  TypeScriptWorkerRequest,
  TypeScriptWorkerResponse,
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

function formatDiagnostic(diagnostic: ts.Diagnostic) {
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')

  if (!diagnostic.file || diagnostic.start === undefined) {
    return `TS${diagnostic.code}: ${message}`
  }

  const position = diagnostic.file.getLineAndCharacterOfPosition(
    diagnostic.start,
  )
  return `${diagnostic.file.fileName}:${position.line + 1}:${position.character + 1} TS${diagnostic.code}: ${message}`
}

function sendMessage(message: TypeScriptWorkerResponse) {
  self.postMessage(message)
}

const inputBridge = createWorkerInputBridge((requestId, prompt) => {
  sendMessage({ type: 'input-request', requestId, prompt })
})

self.onmessage = async (event: MessageEvent<TypeScriptWorkerRequest>) => {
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
        output: `TypeScript entry file not found: ${entryPath}`,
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
    const compilation = ts.transpileModule(entryFile.content, {
      fileName: entryPath,
      reportDiagnostics: true,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        strict: true,
      },
    })
    const errors = (compilation.diagnostics ?? []).filter(
      (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
    )

    if (errors.length > 0) {
      const result: RunResult = {
        output: errors.map(formatDiagnostic).join('\n'),
        succeeded: false,
      }
      sendMessage({ type: 'result', requestId, result })
      return
    }

    const execute = new AsyncFunction(
      'console',
      'input',
      'readline',
      compilation.outputText,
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
