import { useEffect, useRef, useState } from 'react'
import {
  Check,
  FileQuestion,
  FlaskConical,
  Play,
  RotateCcw,
  Share2,
  Square,
  SquarePlus,
  X,
} from 'lucide-react'
import './App.css'
import { CodeEditor } from './components/CodeEditor'
import { DisplayNameGate } from './components/DisplayNameGate'
import { FileExplorer } from './components/FileExplorer'
import { MobileWorkspaceNav, type WorkspaceView } from './components/MobileWorkspaceNav'
import { OutputPanel } from './components/OutputPanel'
import { STARTER_PROJECT } from './data/starterProject'
import { useCollaboration } from './hooks/useCollaboration'
import { useCodeRunner } from './hooks/useCodeRunner'
import { useProjectFiles } from './hooks/useProjectFiles'
import { getLanguageDefinition } from './languages/languageRegistry'
import type {
  Collaborator,
  CollaborationSession,
  CollaborationStatus,
} from './types/collaboration'
import type { SqlResultSet, TestSummary } from './types/execution'

type NamedUser = {
  displayName: string
}

type ProjectIdentity = {
  projectId: string
}

type ProjectEntry = ProjectIdentity & {
  isInvited: boolean
}

type WorkspaceProps = NamedUser & {
  session: CollaborationSession
  participants: Collaborator[]
  collaborationStatus: CollaborationStatus
}

const PROJECT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/

function getOrCreateProjectEntry(): ProjectEntry {
  const url = new URL(window.location.href)
  const existingProjectId = url.searchParams.get('project')

  if (existingProjectId && PROJECT_ID_PATTERN.test(existingProjectId)) {
    return {
      projectId: existingProjectId,
      isInvited: url.searchParams.get('invite') === '1',
    }
  }

  const projectId = crypto.randomUUID()
  url.searchParams.set('project', projectId)
  url.searchParams.delete('invite')
  window.history.replaceState(null, '', url)
  return { projectId, isInvited: false }
}

function displayNameStorageKey(projectId: string) {
  return `relay-display-name:${projectId}`
}

function readStoredDisplayName(projectId: string) {
  try {
    return window.sessionStorage.getItem(displayNameStorageKey(projectId))
  } catch {
    return null
  }
}

function storeDisplayName(projectId: string, displayName: string) {
  try {
    window.sessionStorage.setItem(
      displayNameStorageKey(projectId),
      displayName,
    )
  } catch {
    // The IDE still works when a browser blocks session storage.
  }
}

function collaboratorInitials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function ProjectConnectionScreen({ status }: { status: CollaborationStatus }) {
  const disconnected = status === 'disconnected'

  return (
    <main className="join-screen">
      <section className="join-card" aria-live="polite">
        <div className="join-brand" aria-label="Collab IDE">
          <span className="brand-mark" aria-hidden="true">
            C
          </span>
          <span className="brand-name">Collab</span>
          <span className="brand-product">IDE</span>
        </div>
        <div className="join-copy">
          <span className="join-eyebrow">Shared project</span>
          <h1>{disconnected ? 'Collaboration is offline' : 'Joining project…'}</h1>
          <p>
            {disconnected
              ? 'Start the FastAPI collaboration server, then reconnect.'
              : 'Loading the shared file tree and collaborator presence.'}
          </p>
        </div>
        {disconnected && (
          <button
            className="reconnect-button"
            type="button"
            onClick={() => window.location.reload()}
          >
            Reconnect
          </button>
        )}
      </section>
    </main>
  )
}

function Workspace({
  displayName,
  session,
  participants,
  collaborationStatus,
}: WorkspaceProps) {
  const {
    nodes,
    selectedFile,
    selectedFileId,
    selectedFilePath,
    selectedRuntimePath,
    runtimeFiles,
    editorSession,
    selectFile,
    createFile,
    createFolder,
    moveFile,
    renameNode,
    deleteNode,
  } = useProjectFiles(session)
  const [output, setOutput] = useState(
    `Run ${selectedFile.name} to see its output here.`,
  )
  const [hasError, setHasError] = useState(false)
  const [testSummary, setTestSummary] = useState<TestSummary | null>(null)
  const [sqlResults, setSqlResults] = useState<SqlResultSet[] | null>(null)
  const [executionKind, setExecutionKind] = useState<
    'file' | 'tests' | 'reset-database' | null
  >(null)
  const [shareStatus, setShareStatus] = useState<'idle' | 'copied'>('idle')
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>('editor')
  const shellRef = useRef<HTMLElement>(null)
  const [openFileIds, setOpenFileIds] = useState<string[]>(() => [
    selectedFile.id,
  ])
  const selectedLanguage = getLanguageDefinition(selectedFile.language)
  const {
    status,
    initializationError,
    isRunning,
    inputRequest,
    inputMaxLength,
    runningLanguage,
    runFile,
    runPythonTests,
    sqlDatabaseSchema,
    previewSqlTable,
    resetSqlDatabase,
    submitInput,
    stopExecution,
  } = useCodeRunner(selectedFile.language)

  const openFiles = openFileIds
    .map((fileId) => nodes.find((node) => node.id === fileId))
    .filter((node) => node?.type === 'file')

  if (
    openFileIds.length > 0 &&
    !openFiles.some((file) => file.id === selectedFile.id)
  ) {
    openFiles.push(selectedFile)
  }

  const hasOpenFile = openFiles.length > 0

  useEffect(() => {
    const viewport = window.visualViewport
    const shell = shellRef.current
    if (!viewport || !shell) return

    const updateHeight = () => {
      if (viewport.scale === 1) {
        shell.style.setProperty('--workspace-viewport-height', `${viewport.height}px`)
      }
    }

    updateHeight()
    viewport.addEventListener('resize', updateHeight)
    return () => viewport.removeEventListener('resize', updateHeight)
  }, [])

  useEffect(() => {
    session.awareness.setLocalStateField(
      'activeFile',
      hasOpenFile
        ? { id: selectedFile.id, path: selectedFilePath }
        : null,
    )

    if (!hasOpenFile) {
      session.awareness.setLocalStateField('selection', null)
    }
  }, [
    hasOpenFile,
    selectedFile.id,
    selectedFilePath,
    session.awareness,
  ])

  const handleSelectFile = (fileId: string) => {
    const file = nodes.find((node) => node.id === fileId)
    if (!file || file.type !== 'file') return

    setOpenFileIds((currentIds) =>
      currentIds.includes(fileId) ? currentIds : [...currentIds, fileId],
    )
    selectFile(fileId)
    setWorkspaceView('editor')
    setOutput(`Run ${file.name} to see its output here.`)
    setHasError(false)
    setTestSummary(null)
    setSqlResults(null)
  }

  const handleRun = async () => {
    setWorkspaceView('output')
    setOutput(`Running ${selectedFile.name}...`)
    setHasError(false)
    setTestSummary(null)
    setSqlResults(null)
    setExecutionKind('file')

    try {
      const result = await runFile(
        selectedFile.language,
        runtimeFiles,
        selectedRuntimePath,
      )
      setOutput(result.output || 'Program finished with no output.')
      setHasError(!result.succeeded)
      setSqlResults(result.sqlResults ?? null)
    } finally {
      setExecutionKind(null)
    }
  }

  const handleRunTests = async () => {
    if (!selectedLanguage.supportsTests) return
    setWorkspaceView('output')

    setOutput('Discovering tests/test_*.py...')
    setHasError(false)
    setTestSummary(null)
    setSqlResults(null)
    setExecutionKind('tests')

    try {
      const result = await runPythonTests(runtimeFiles)
      setOutput(result.output)
      setHasError(!result.succeeded)
      setTestSummary(result.testSummary ?? null)
    } finally {
      setExecutionKind(null)
    }
  }

  const handleResetDatabase = async () => {
    if (selectedFile.language !== 'sql') return
    setWorkspaceView('output')

    setOutput('Resetting SQLite database...')
    setHasError(false)
    setTestSummary(null)
    setSqlResults(null)
    setExecutionKind('reset-database')

    try {
      const result = await resetSqlDatabase()
      setOutput(result.output)
      setHasError(!result.succeeded)
    } finally {
      setExecutionKind(null)
    }
  }

  const handlePreviewTable = async (tableName: string) => {
    setWorkspaceView('output')
    setOutput(`Loading ${tableName}...`)
    setHasError(false)
    setTestSummary(null)
    setSqlResults(null)

    const result = await previewSqlTable(tableName)
    setOutput(result.output)
    setHasError(!result.succeeded)
    setSqlResults(result.sqlResults ?? null)
  }

  const handleCreateFile = (name: string) => {
    const result = createFile(name)

    if (result.ok && result.node.type === 'file') {
      setWorkspaceView('editor')
      setOpenFileIds((currentIds) =>
        currentIds.includes(result.node.id)
          ? currentIds
          : [...currentIds, result.node.id],
      )
      setOutput(`Run ${result.node.name} to see its output here.`)
      setHasError(false)
      setTestSummary(null)
      setSqlResults(null)
    }

    return result
  }

  const handleCloseTab = (fileId: string) => {
    const closingIndex = openFiles.findIndex((file) => file.id === fileId)
    const remainingFiles = openFiles.filter((file) => file.id !== fileId)
    setOpenFileIds(remainingFiles.map((file) => file.id))

    if (fileId === selectedFileId && remainingFiles.length > 0) {
      const nextIndex = Math.max(0, closingIndex - 1)
      handleSelectFile(remainingFiles[nextIndex].id)
    }
  }

  const handleShare = async () => {
    const invitationUrl = new URL(window.location.href)
    invitationUrl.searchParams.set('invite', '1')

    try {
      await navigator.clipboard.writeText(invitationUrl.toString())
      setShareStatus('copied')
    } catch {
      window.prompt('Copy this invitation link:', invitationUrl.toString())
    }
  }

  const runningLanguageDefinition = runningLanguage
    ? getLanguageDefinition(runningLanguage)
    : null
  const runtimeLabel =
    status === 'ready'
      ? inputRequest
        ? `${runningLanguageDefinition?.label ?? selectedLanguage.label} waiting for input`
        : isRunning
        ? `${runningLanguageDefinition?.label ?? selectedLanguage.label} running`
        : `${selectedLanguage.label} ready`
      : status === 'error'
        ? 'Runtime unavailable'
        : `Loading ${selectedLanguage.label}`

  return (
    <main className="ide-shell" ref={shellRef} data-running={isRunning}>
      <header className="topbar">
        <div className="brand" aria-label="Collab IDE">
          <span className="brand-mark" aria-hidden="true">
            C
          </span>
          <span className="brand-name">Collab</span>
          <span className="brand-product">IDE</span>
        </div>

        <div className="topbar-actions">
          <a
            className="new-workspace-button"
            href={window.location.pathname}
            target="_blank"
            rel="noreferrer"
            title="Open a separate workspace in a new tab"
            aria-label="New workspace"
          >
            <SquarePlus aria-hidden="true" />
            <span>New</span>
          </a>
          <button
            className="share-button"
            type="button"
            title="Copy a link to this project"
            aria-label={shareStatus === 'copied' ? 'Invitation link copied' : 'Share workspace'}
            onClick={handleShare}
          >
            {shareStatus === 'copied' ? <Check aria-hidden="true" /> : <Share2 aria-hidden="true" />}
            <span aria-live="polite">
              {shareStatus === 'copied' ? 'Copied' : 'Share'}
            </span>
          </button>
          <div
            className={`collaboration-status collaboration-status--${collaborationStatus}`}
            title={`You are ${displayName}`}
          >
            <div className="collaborator-avatars" aria-hidden="true">
              {participants.slice(0, 3).map((participant) => (
                <span
                  className="collaborator-avatar"
                  key={participant.clientId}
                  style={{ backgroundColor: participant.color }}
                >
                  {collaboratorInitials(participant.name)}
                </span>
              ))}
            </div>
            <span>
              {collaborationStatus === 'connected'
                ? `${displayName} · ${participants.length} online`
                : 'Reconnecting…'}
            </span>
          </div>
          <div className={`runtime-status runtime-status--${status}`}>
            <span className="status-dot" aria-hidden="true" />
            {runtimeLabel}
          </div>
          {selectedFile.language === 'sql' && (
            <button
              className="database-button"
              type="button"
              title="Clear this browser's running SQLite database"
              aria-label="Reset database"
              onClick={handleResetDatabase}
              disabled={status !== 'ready' || isRunning}
            >
              <RotateCcw aria-hidden="true" />
              <span>{executionKind === 'reset-database' ? 'Resetting' : 'Reset DB'}</span>
            </button>
          )}
          <button
            className="test-button"
            type="button"
            aria-label="Run Python tests"
            data-supported={selectedLanguage.supportsTests}
            title={
              selectedLanguage.supportsTests
                ? 'Run Python tests'
                : 'The test runner currently supports Python files'
            }
            onClick={handleRunTests}
            disabled={
              !selectedLanguage.supportsTests ||
              status !== 'ready' ||
              isRunning
            }
          >
            <FlaskConical aria-hidden="true" />
            <span>{executionKind === 'tests' ? 'Testing' : 'Tests'}</span>
          </button>
          <button
            className="run-button"
            type="button"
            onClick={handleRun}
            disabled={status !== 'ready' || isRunning || !hasOpenFile}
          >
            <Play aria-hidden="true" />
            {executionKind === 'file' ? 'Running' : 'Run'}
          </button>
          <button
            className="stop-button"
            type="button"
            onClick={stopExecution}
            disabled={!isRunning}
          >
            <Square aria-hidden="true" />
            Stop
          </button>
        </div>
      </header>

      <MobileWorkspaceNav view={workspaceView} onViewChange={setWorkspaceView} />

      <section className="workspace" data-view={workspaceView} aria-label="Code workspace">
        <FileExplorer
          nodes={nodes}
          collaborators={participants}
          selectedFileId={selectedFileId}
          onSelectFile={handleSelectFile}
          onCreateFile={handleCreateFile}
          onCreateFolder={createFolder}
          onMoveFile={moveFile}
          onRenameNode={renameNode}
          onDeleteNode={deleteNode}
          databaseSchema={sqlDatabaseSchema}
          isDatabaseBusy={isRunning}
          onPreviewTable={handlePreviewTable}
        />

        <div className="editor-pane" id="workspace-editor">
          <div className="pane-tabs" role="tablist" aria-label="Open files">
            {openFiles.map((file) => {
              const isActive = file.id === selectedFileId
              const language = getLanguageDefinition(file.language)

              return (
                <div
                  className={`file-tab ${isActive ? 'file-tab--active' : ''}`}
                  key={file.id}
                >
                  <button
                    className="file-tab-select"
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    tabIndex={isActive ? 0 : -1}
                    title={`Open ${file.name}`}
                    onClick={() => handleSelectFile(file.id)}
                  >
                    <span
                      className={`language-icon language-icon--${file.language}`}
                      aria-hidden="true"
                    >
                      {language.iconLabel}
                    </span>
                    <span>{file.name}</span>
                  </button>
                  <button
                    className="file-tab-close"
                    type="button"
                    aria-label={`Close ${file.name}`}
                    title={`Close ${file.name}`}
                    onClick={() => handleCloseTab(file.id)}
                  >
                    <X aria-hidden="true" />
                  </button>
                </div>
              )
            })}
          </div>
          {hasOpenFile ? (
            <CodeEditor
              path={selectedFilePath}
              language={selectedFile.language}
              value={selectedFile.content}
              onChange={() => undefined}
              collaboration={editorSession}
              participants={participants}
            />
          ) : (
            <div className="empty-editor" aria-live="polite">
              <FileQuestion aria-hidden="true" />
              <strong>Oops. You’re looking at nothing.</strong>
              <span>
                Open a file from Explorer. The code is still there—we checked.
              </span>
            </div>
          )}
        </div>

        <OutputPanel
          fileName={selectedFile.name}
          output={initializationError ?? output}
          hasError={hasError || status === 'error'}
          testSummary={testSummary}
          sqlResults={sqlResults}
          inputRequest={inputRequest}
          inputMaxLength={inputMaxLength}
          onSubmitInput={submitInput}
          onClear={() => {
            setOutput('')
            setHasError(false)
            setTestSummary(null)
            setSqlResults(null)
          }}
        />
      </section>

      <footer className="statusbar">
        <span className="active-path">
          {hasOpenFile ? selectedFilePath : 'No file open'}
        </span>
        <span>{selectedLanguage.runtimeLabel}</span>
        <span>Spaces: 4</span>
        <span>UTF-8</span>
      </footer>
    </main>
  )
}

function Ide({ displayName, projectId }: NamedUser & ProjectIdentity) {
  const collaboration = useCollaboration({
    displayName,
    projectId,
    initialNodes: STARTER_PROJECT,
  })

  if (!collaboration.session) {
    return <ProjectConnectionScreen status={collaboration.status} />
  }

  return (
    <Workspace
      displayName={displayName}
      session={collaboration.session}
      participants={collaboration.participants}
      collaborationStatus={collaboration.status}
    />
  )
}

function App() {
  const [projectEntry] = useState(getOrCreateProjectEntry)
  const [displayName, setDisplayName] = useState<string | null>(() =>
    readStoredDisplayName(projectEntry.projectId),
  )

  const handleJoin = (nextDisplayName: string) => {
    storeDisplayName(projectEntry.projectId, nextDisplayName)
    setDisplayName(nextDisplayName)
  }

  if (!displayName) {
    return (
      <DisplayNameGate
        isInvited={projectEntry.isInvited}
        onJoin={handleJoin}
      />
    )
  }

  return <Ide displayName={displayName} projectId={projectEntry.projectId} />
}

export default App
