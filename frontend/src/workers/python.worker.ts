import {
  loadPyodide,
  version as pyodideVersion,
  type PyodideAPI,
} from 'pyodide'
import type {
  PythonWorkerRequest,
  PythonWorkerResponse,
  RunResult,
  RuntimeFile,
  TestSummary,
} from '../types/execution'
import { createWorkerInputBridge } from '../runtime/runtimeInput'

const PYODIDE_INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${pyodideVersion}/full/`
const PROJECT_ROOT = '/project'

const PREPARE_PROJECT_PYTHON = `
import importlib
import os
import sys

os.chdir("/project")

for path in ("/project", "/project/src"):
    if path not in sys.path:
        sys.path.insert(0, path)

for module_name, module in list(sys.modules.items()):
    module_file = getattr(module, "__file__", "") or ""
    if module_file.startswith("/project/"):
        del sys.modules[module_name]

importlib.invalidate_caches()
`

const TEST_RUNNER_PYTHON = `
import io
import json
import unittest


class RelayTestResult(unittest.TextTestResult):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.cases = []

    def addSuccess(self, test):
        super().addSuccess(test)
        self.cases.append({
            "id": test.id(),
            "status": "passed",
            "details": "",
        })

    def addFailure(self, test, error):
        super().addFailure(test, error)
        self.cases.append({
            "id": test.id(),
            "status": "failed",
            "details": self._exc_info_to_string(error, test),
        })

    def addError(self, test, error):
        super().addError(test, error)
        self.cases.append({
            "id": test.id(),
            "status": "error",
            "details": self._exc_info_to_string(error, test),
        })

    def addSkip(self, test, reason):
        super().addSkip(test, reason)
        self.cases.append({
            "id": test.id(),
            "status": "skipped",
            "details": reason,
        })


stream = io.StringIO()
loader = unittest.TestLoader()
suite = loader.discover(
    "/project/tests",
    pattern="test_*.py",
)
runner = unittest.TextTestRunner(
    stream=stream,
    verbosity=2,
    resultclass=RelayTestResult,
)
result = runner.run(suite)

payload = {
    "total": result.testsRun,
    "passed": sum(case["status"] == "passed" for case in result.cases),
    "failed": len(result.failures),
    "errors": len(result.errors),
    "skipped": len(result.skipped),
    "cases": result.cases,
    "runnerOutput": stream.getvalue(),
}

json.dumps(payload)
`

function formatError(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function sendMessage(message: PythonWorkerResponse) {
  self.postMessage(message)
}

function safeProjectPath(path: string) {
  const segments = path.replaceAll('\\', '/').split('/')
  if (
    path.startsWith('/') ||
    segments.some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    throw new Error(`Invalid project path: ${path}`)
  }

  return `${PROJECT_ROOT}/${segments.join('/')}`
}

function removeTree(runtime: PyodideAPI, path: string) {
  for (const entry of runtime.FS.readdir(path)) {
    if (entry === '.' || entry === '..') continue

    const childPath = `${path}/${entry}`
    if (runtime.FS.isDir(runtime.FS.stat(childPath).mode)) {
      removeTree(runtime, childPath)
    } else {
      runtime.FS.unlink(childPath)
    }
  }

  runtime.FS.rmdir(path)
}

function ensureDirectory(runtime: PyodideAPI, path: string) {
  const segments = path.split('/').filter(Boolean)
  let currentPath = ''

  for (const segment of segments) {
    currentPath += `/${segment}`

    try {
      runtime.FS.stat(currentPath)
    } catch {
      runtime.FS.mkdir(currentPath)
    }
  }
}

function syncProject(runtime: PyodideAPI, files: RuntimeFile[]) {
  runtime.FS.chdir('/')

  try {
    removeTree(runtime, PROJECT_ROOT)
  } catch {
    // The project directory does not exist before the first execution.
  }

  ensureDirectory(runtime, PROJECT_ROOT)

  for (const file of files) {
    const filePath = safeProjectPath(file.path)
    const directoryPath = filePath.slice(0, filePath.lastIndexOf('/'))
    ensureDirectory(runtime, directoryPath)
    runtime.FS.writeFile(filePath, file.content)
  }
}

const inputBridge = createWorkerInputBridge((requestId, prompt) => {
  sendMessage({ type: 'input-request', requestId, prompt })
})

function createInputReader(requestId: string, output: string[]) {
  return async (rawPrompt: unknown) => {
    const prompt = String(rawPrompt ?? '')
    const value = await inputBridge.request(requestId, prompt)
    output.push(`${prompt}${value}`)
    return value
  }
}

const runtimePromise: Promise<PyodideAPI> = loadPyodide({
  indexURL: PYODIDE_INDEX_URL,
  stdout: () => undefined,
  stderr: () => undefined,
})

runtimePromise
  .then(() => sendMessage({ type: 'ready' }))
  .catch((error: unknown) => {
    sendMessage({
      type: 'runtime-error',
      message: `Pyodide could not start. Check your network connection and reload.\n\n${formatError(error)}`,
    })
  })

self.onmessage = async (event: MessageEvent<PythonWorkerRequest>) => {
  if (event.data.type === 'input-response') {
    inputBridge.respond(event.data.requestId, event.data.value)
    return
  }

  const { requestId, files } = event.data
  const output: string[] = []
  let wroteToStderr = false

  try {
    const runtime = await runtimePromise

    runtime.setStdout({ batched: (text) => output.push(text) })
    runtime.setStderr({
      batched: (text) => {
        wroteToStderr = true
        output.push(text)
      },
    })

    try {
      syncProject(runtime, files)
      await runtime.runPythonAsync(PREPARE_PROJECT_PYTHON)

      if (event.data.type === 'run-file') {
        const entryPath = safeProjectPath(event.data.entryPath)
        runtime.globals.set(
          '__relay_read_input',
          createInputReader(requestId, output),
        )
        await runtime.runPythonAsync(`
import builtins
from pyodide.ffi import run_sync

if not hasattr(builtins, "__relay_original_input"):
    builtins.__relay_original_input = builtins.input

def __relay_input(prompt=""):
    return str(run_sync(__relay_read_input(str(prompt))))

builtins.input = __relay_input
`)
        try {
          await runtime.runPythonAsync(
            `import runpy\nrunpy.run_path(${JSON.stringify(entryPath)}, run_name="__main__")`,
          )
        } finally {
          await runtime.runPythonAsync(
            'import builtins\nbuiltins.input = builtins.__relay_original_input',
          )
          runtime.globals.delete('__relay_read_input')
        }

        const result: RunResult = {
          output: output.join('\n'),
          succeeded: !wroteToStderr,
        }
        sendMessage({ type: 'result', requestId, result })
        return
      }

      const rawSummary = await runtime.runPythonAsync(TEST_RUNNER_PYTHON)
      const parsedSummary = JSON.parse(String(rawSummary)) as TestSummary & {
        runnerOutput: string
      }
      const { runnerOutput, ...testSummary } = parsedSummary
      const noTestsFound = testSummary.total === 0
      const result: RunResult = {
        output: noTestsFound
          ? 'No tests found. Add files matching tests/test_*.py.'
          : [...output, runnerOutput.trim()].filter(Boolean).join('\n'),
        succeeded:
          !noTestsFound &&
          testSummary.failed === 0 &&
          testSummary.errors === 0,
        testSummary,
      }
      sendMessage({ type: 'result', requestId, result })
    } catch (error: unknown) {
      const result: RunResult = {
        output: [...output, formatError(error)].filter(Boolean).join('\n'),
        succeeded: false,
      }
      sendMessage({ type: 'result', requestId, result })
    }
  } catch {
    // The runtimePromise already reports initialization failures above.
  }
}
