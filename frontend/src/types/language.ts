export type LanguageId =
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'lua'
  | 'sql'

export type RunnerId =
  | 'pyodide'
  | 'browser-javascript'
  | 'typescript-compiler'
  | 'wasmoon'
  | 'sqlite-wasm'

export type LanguageDefinition = {
  id: LanguageId
  label: string
  extensions: readonly string[]
  monacoLanguage: string
  runner: RunnerId
  iconLabel: string
  runtimeLabel: string
  supportsTests: boolean
}
