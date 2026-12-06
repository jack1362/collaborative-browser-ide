export type RuntimeStatus = 'loading' | 'ready' | 'error'

export type RuntimeInputRequest = {
  requestId: string
  prompt: string
}

export type RuntimeInputResponse = {
  type: 'input-response'
  requestId: string
  value: string
}

export type RunResult = {
  output: string
  succeeded: boolean
  testSummary?: TestSummary
  sqlResults?: SqlResultSet[]
  sqlSchema?: SqlTableSchema[]
}

export type SqlCellValue = string | number | null

export type SqlResultSet = {
  columns: string[]
  rows: SqlCellValue[][]
}

export type SqlColumnSchema = {
  name: string
  dataType: string
  notNull: boolean
  primaryKey: boolean
}

export type SqlTableSchema = {
  name: string
  columns: SqlColumnSchema[]
}

export type RuntimeFile = {
  path: string
  content: string
}

export type TestCaseResult = {
  id: string
  status: 'passed' | 'failed' | 'error' | 'skipped'
  details: string
}

export type TestSummary = {
  total: number
  passed: number
  failed: number
  errors: number
  skipped: number
  cases: TestCaseResult[]
}

export type PythonWorkerRequest =
  | {
      type: 'run-file'
      requestId: string
      files: RuntimeFile[]
      entryPath: string
    }
  | {
      type: 'run-tests'
      requestId: string
      files: RuntimeFile[]
    }
  | RuntimeInputResponse

export type JavaScriptWorkerRequest =
  | {
      type: 'run-file'
      requestId: string
      files: RuntimeFile[]
      entryPath: string
    }
  | RuntimeInputResponse

export type TypeScriptWorkerRequest =
  | {
      type: 'run-file'
      requestId: string
      files: RuntimeFile[]
      entryPath: string
    }
  | RuntimeInputResponse

export type LuaWorkerRequest =
  | {
      type: 'run-file'
      requestId: string
      files: RuntimeFile[]
      entryPath: string
    }
  | RuntimeInputResponse

export type SqlWorkerRequest =
  | {
      type: 'run-file'
      requestId: string
      files: RuntimeFile[]
      entryPath: string
    }
  | {
      type: 'reset-database'
      requestId: string
    }
  | {
      type: 'preview-table'
      requestId: string
      tableName: string
    }

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'result'; requestId: string; result: RunResult }
  | { type: 'runtime-error'; message: string }

export type InteractiveWorkerResponse =
  | WorkerResponse
  | {
      type: 'input-request'
      requestId: string
      prompt: string
    }

export type PythonWorkerResponse = InteractiveWorkerResponse
export type JavaScriptWorkerResponse = InteractiveWorkerResponse
export type TypeScriptWorkerResponse = InteractiveWorkerResponse
export type LuaWorkerResponse = InteractiveWorkerResponse
export type SqlWorkerResponse = WorkerResponse
