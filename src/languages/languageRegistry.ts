import type {
  LanguageDefinition,
  LanguageId,
} from '../types/language'

export const LANGUAGE_DEFINITIONS: readonly LanguageDefinition[] = [
  {
    id: 'python',
    label: 'Python',
    extensions: ['.py'],
    monacoLanguage: 'python',
    runner: 'pyodide',
    iconLabel: 'Py',
    runtimeLabel: 'Python 3 · Pyodide',
    supportsTests: true,
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    extensions: ['.js'],
    monacoLanguage: 'javascript',
    runner: 'browser-javascript',
    iconLabel: 'JS',
    runtimeLabel: 'JavaScript · Web Worker',
    supportsTests: false,
  },
  {
    id: 'typescript',
    label: 'TypeScript',
    extensions: ['.ts'],
    monacoLanguage: 'typescript',
    runner: 'typescript-compiler',
    iconLabel: 'TS',
    runtimeLabel: 'TypeScript · Browser compiler',
    supportsTests: false,
  },
  {
    id: 'lua',
    label: 'Lua',
    extensions: ['.lua'],
    monacoLanguage: 'lua',
    runner: 'wasmoon',
    iconLabel: 'Lu',
    runtimeLabel: 'Lua 5.4 · Wasmoon',
    supportsTests: false,
  },
  {
    id: 'sql',
    label: 'SQL',
    extensions: ['.sql'],
    monacoLanguage: 'sql',
    runner: 'sqlite-wasm',
    iconLabel: 'DB',
    runtimeLabel: 'SQLite · WebAssembly',
    supportsTests: false,
  },
]

export function getLanguageDefinition(languageId: LanguageId) {
  const definition = LANGUAGE_DEFINITIONS.find(
    (candidate) => candidate.id === languageId,
  )

  if (!definition) {
    throw new Error(`Unsupported language: ${languageId}`)
  }

  return definition
}

export function getLanguageForFileName(fileName: string) {
  const normalizedName = fileName.toLowerCase()

  return LANGUAGE_DEFINITIONS.find((definition) =>
    definition.extensions.some((extension) =>
      normalizedName.endsWith(extension),
    ),
  )
}

export function isLanguageId(value: unknown): value is LanguageId {
  return LANGUAGE_DEFINITIONS.some((definition) => definition.id === value)
}

export function supportedExtensionsLabel() {
  return LANGUAGE_DEFINITIONS.flatMap(
    (definition) => definition.extensions,
  ).join(' or ')
}
