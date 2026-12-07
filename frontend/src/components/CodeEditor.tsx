import Editor, { type Monaco } from '@monaco-editor/react'
import { useEffect, useState } from 'react'
import type { editor as MonacoEditor } from 'monaco-editor'
import { bindCollaboration } from '../editor/bindCollaboration'
import { getLanguageDefinition } from '../languages/languageRegistry'
import type {
  Collaborator,
  EditorCollaborationSession,
} from '../types/collaboration'
import type { LanguageId } from '../types/language'

type CodeEditorProps = {
  path: string
  language: LanguageId
  value: string
  onChange: (value: string) => void
  collaboration: EditorCollaborationSession | null
  participants: Collaborator[]
}

let runtimeTypesConfigured = false

function configureRuntimeTypes(monaco: Monaco) {
  if (runtimeTypesConfigured) return

  const runtimeTypes = `
/** Request one line from Collab IDE's interactive input panel. */
declare function input(prompt?: string): Promise<string>

/** Alias for input(). */
declare function readline(prompt?: string): Promise<string>
`
  monaco.languages.typescript.typescriptDefaults.addExtraLib(
    runtimeTypes,
    'file:///relay-ide-runtime.d.ts',
  )
  monaco.languages.typescript.javascriptDefaults.addExtraLib(
    runtimeTypes,
    'file:///relay-ide-runtime.d.ts',
  )
  runtimeTypesConfigured = true
}

function cursorStyles(participants: Collaborator[]) {
  return participants
    .filter((participant) => !participant.isLocal)
    .map((participant) => {
      const color = /^#[0-9a-f]{6}$/i.test(participant.color)
        ? participant.color
        : '#38bdf8'
      const label = JSON.stringify(participant.name)

      return `
        .yRemoteSelection-${participant.clientId} { background: ${color}35; }
        .yRemoteSelectionHead-${participant.clientId} { border-left: 2px solid ${color}; }
        .yRemoteSelectionHead-${participant.clientId}::after {
          content: ${label};
          background: ${color};
        }
      `
    })
    .join('\n')
}

export function CodeEditor({
  path,
  language,
  value,
  onChange,
  collaboration,
  participants,
}: CodeEditorProps) {
  const [editorMount, setEditorMount] = useState<{
    editor: MonacoEditor.IStandaloneCodeEditor
    monaco: Monaco
  } | null>(null)

  useEffect(() => {
    if (!editorMount || !collaboration || collaboration.fileKey !== path) return

    return bindCollaboration({
      text: collaboration.text,
      awareness: collaboration.awareness,
      editor: editorMount.editor,
      monaco: editorMount.monaco,
    })
  }, [collaboration, editorMount, path])

  const languageDefinition = getLanguageDefinition(language)

  return (
    <div
      className="code-editor"
      aria-label={`${languageDefinition.label} code editor`}
    >
      <style>{cursorStyles(participants)}</style>
      <Editor
        beforeMount={configureRuntimeTypes}
        language={languageDefinition.monacoLanguage}
        path={path}
        theme="vs-dark"
        // Yjs owns the Monaco model while collaborating. Passing React's
        // slightly older snapshot as `value` creates a second writer that can
        // overwrite rapid remote edits before the next render catches up.
        value={collaboration ? undefined : value}
        defaultValue={value}
        onChange={(nextValue) => {
          if (!collaboration) onChange(nextValue ?? '')
        }}
        onMount={(editor, monaco) => setEditorMount({ editor, monaco })}
        loading={<div className="editor-loading">Loading editor...</div>}
        options={{
          automaticLayout: true,
          fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
          fontSize: 14,
          lineHeight: 23,
          minimap: { enabled: false },
          padding: { top: 18 },
          renderLineHighlight: 'line',
          roundedSelection: false,
          scrollBeyondLastLine: false,
          smoothScrolling: true,
          tabSize: 4,
          wordWrap: 'on',
        }}
      />
    </div>
  )
}
