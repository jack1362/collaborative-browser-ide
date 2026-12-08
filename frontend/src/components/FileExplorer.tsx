import {
  useState,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import {
  Check,
  FilePlus,
  FolderPlus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react'
import type { NodeOperationResult, ProjectNode } from '../types/project'
import type { Collaborator } from '../types/collaboration'
import type { SqlTableSchema } from '../types/execution'
import { getLanguageDefinition } from '../languages/languageRegistry'
import { DatabaseExplorer } from './DatabaseExplorer'

const FILE_DRAG_TYPE = 'application/x-relay-file-id'

type CreateMode = 'file' | 'folder'
type OperationFeedback = { type: 'success' | 'error'; message: string }

type FileExplorerProps = {
  nodes: ProjectNode[]
  collaborators: Collaborator[]
  selectedFileId: string
  onSelectFile: (fileId: string) => void
  onCreateFile: (name: string) => NodeOperationResult
  onCreateFolder: (name: string) => NodeOperationResult
  onMoveFile: (fileId: string, folderId: string) => NodeOperationResult
  onRenameNode: (nodeId: string, name: string) => NodeOperationResult
  onDeleteNode: (nodeId: string) => NodeOperationResult
  databaseSchema: SqlTableSchema[]
  isDatabaseBusy: boolean
  onPreviewTable: (tableName: string) => void
}

type TreeNodeProps = Pick<
  FileExplorerProps,
  'nodes' | 'collaborators' | 'selectedFileId' | 'onSelectFile'
> & {
  node: ProjectNode
  depth: number
  collapsedFolderIds: Set<string>
  draggedFileId: string | null
  dropTargetFolderId: string | null
  onToggleFolder: (folderId: string) => void
  onFileDragStart: (event: DragEvent<HTMLButtonElement>, fileId: string) => void
  onFileDragEnd: () => void
  onFolderDragOver: (
    event: DragEvent<HTMLButtonElement>,
    folderId: string,
  ) => void
  onFolderDragLeave: (folderId: string) => void
  onFolderDrop: (
    event: DragEvent<HTMLButtonElement>,
    folderId: string,
  ) => void
  onRenameNode: FileExplorerProps['onRenameNode']
  onDeleteNode: FileExplorerProps['onDeleteNode']
  onFeedback: (feedback: OperationFeedback | null) => void
}

function TreeNode({
  node,
  nodes,
  collaborators,
  selectedFileId,
  onSelectFile,
  depth,
  collapsedFolderIds,
  draggedFileId,
  dropTargetFolderId,
  onToggleFolder,
  onFileDragStart,
  onFileDragEnd,
  onFolderDragOver,
  onFolderDragLeave,
  onFolderDrop,
  onRenameNode,
  onDeleteNode,
  onFeedback,
}: TreeNodeProps) {
  const [isRenaming, setIsRenaming] = useState(false)
  const [renameDraft, setRenameDraft] = useState(node.name)
  const [renameError, setRenameError] = useState('')

  const beginRename = () => {
    setRenameDraft(node.name)
    setRenameError('')
    setIsRenaming(true)
    onFeedback(null)
  }

  const cancelRename = () => {
    setIsRenaming(false)
    setRenameError('')
  }

  const submitRename = (event: FormEvent) => {
    event.preventDefault()
    const result = onRenameNode(node.id, renameDraft)

    if (!result.ok) {
      setRenameError(result.error)
      return
    }

    setIsRenaming(false)
    onFeedback({
      type: 'success',
      message: `Renamed ${node.name} to ${result.node.name}.`,
    })
  }

  const requestDelete = () => {
    const message =
      node.type === 'folder'
        ? `Delete ${node.name} and everything inside it for everyone?`
        : `Delete ${node.name} for everyone?`

    if (!window.confirm(message)) return

    const result = onDeleteNode(node.id)
    if (!result.ok) {
      onFeedback({ type: 'error', message: result.error })
      return
    }

    onFeedback({ type: 'success', message: `Deleted ${node.name}.` })
  }

  const renameForm = (
    <form
      className="tree-rename-form"
      style={{ paddingLeft: 10 + depth * 15 }}
      onSubmit={submitRename}
    >
      <input
        autoFocus
        value={renameDraft}
        aria-label={`Rename ${node.name}`}
        aria-invalid={Boolean(renameError)}
        onChange={(event) => {
          setRenameDraft(event.target.value)
          setRenameError('')
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') cancelRename()
        }}
        onFocus={(event) => {
          const extensionIndex =
            node.type === 'file' ? event.currentTarget.value.lastIndexOf('.') : -1
          event.currentTarget.setSelectionRange(
            0,
            extensionIndex > 0 ? extensionIndex : event.currentTarget.value.length,
          )
        }}
      />
      <button type="submit" title="Save name" aria-label="Save name">
        <Check aria-hidden="true" />
      </button>
      <button
        type="button"
        title="Cancel rename"
        aria-label="Cancel rename"
        onClick={cancelRename}
      >
        <X aria-hidden="true" />
      </button>
      {renameError && <span role="alert">{renameError}</span>}
    </form>
  )

  const nodeActions = node.parentId !== null && (
    <span className="tree-node-actions">
      <button
        className="tree-rename-action"
        type="button"
        title={`Rename ${node.name}`}
        aria-label={`Rename ${node.name}`}
        onClick={beginRename}
      >
        <Pencil aria-hidden="true" />
      </button>
      <button
        className="tree-delete-action"
        type="button"
        title={`Delete ${node.name}`}
        aria-label={`Delete ${node.name}`}
        onClick={requestDelete}
      >
        <Trash2 aria-hidden="true" />
      </button>
    </span>
  )

  if (node.type === 'file') {
    const language = getLanguageDefinition(node.language)
    const viewers = collaborators.filter(
      (collaborator) => collaborator.activeFileId === node.id,
    )

    return (
      <div
        className="tree-node-row"
        role="treeitem"
        aria-selected={node.id === selectedFileId}
      >
        {isRenaming ? (
          renameForm
        ) : (
          <>
            <button
              className={`tree-file ${node.id === selectedFileId ? 'tree-file--selected' : ''} ${node.id === draggedFileId ? 'tree-file--dragging' : ''}`}
              style={{ paddingLeft: 14 + depth * 15 }}
              type="button"
              draggable
              title="Open file; drag it onto a folder to move it"
              onClick={() => onSelectFile(node.id)}
              onDragStart={(event) => onFileDragStart(event, node.id)}
              onDragEnd={onFileDragEnd}
            >
              <span
                className={`tree-language-icon language-icon--${node.language}`}
                aria-hidden="true"
              >
                {language.iconLabel}
              </span>
              <span className="tree-node-name">{node.name}</span>
              {viewers.length > 0 && (
                <span
                  className="tree-file-presence"
                  aria-label="Viewing this file"
                >
                  {viewers.slice(0, 3).map((viewer) => (
                    <span
                      className="tree-presence-dot"
                      key={viewer.clientId}
                      title={`${viewer.name} is viewing this file`}
                      style={{ backgroundColor: viewer.color }}
                    />
                  ))}
                </span>
              )}
            </button>
            {nodeActions}
          </>
        )}
      </div>
    )
  }

  const children = nodes.filter((child) => child.parentId === node.id)
  const isCollapsed = collapsedFolderIds.has(node.id)
  const isDropTarget = dropTargetFolderId === node.id

  return (
    <div role="treeitem" aria-expanded={!isCollapsed}>
      <div className="tree-node-row">
        {isRenaming ? (
          renameForm
        ) : (
          <>
            <button
              className={`tree-folder ${isDropTarget ? 'tree-folder--drop-target' : ''}`}
              style={{ paddingLeft: 10 + depth * 15 }}
              type="button"
              title="Open or close folder; drop a file here to move it"
              onClick={() => onToggleFolder(node.id)}
              onDragOver={(event) => onFolderDragOver(event, node.id)}
              onDragLeave={() => onFolderDragLeave(node.id)}
              onDrop={(event) => onFolderDrop(event, node.id)}
            >
              <span className="tree-chevron" aria-hidden="true">
                {isCollapsed ? '▸' : '▾'}
              </span>
              <span className="tree-node-name">{node.name}</span>
            </button>
            {nodeActions}
          </>
        )}
      </div>
      {!isCollapsed && (
        <div role="group">
          {children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              nodes={nodes}
              collaborators={collaborators}
              selectedFileId={selectedFileId}
              onSelectFile={onSelectFile}
              depth={depth + 1}
              collapsedFolderIds={collapsedFolderIds}
              draggedFileId={draggedFileId}
              dropTargetFolderId={dropTargetFolderId}
              onToggleFolder={onToggleFolder}
              onFileDragStart={onFileDragStart}
              onFileDragEnd={onFileDragEnd}
              onFolderDragOver={onFolderDragOver}
              onFolderDragLeave={onFolderDragLeave}
              onFolderDrop={onFolderDrop}
              onRenameNode={onRenameNode}
              onDeleteNode={onDeleteNode}
              onFeedback={onFeedback}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export function FileExplorer({
  nodes,
  collaborators,
  selectedFileId,
  onSelectFile,
  onCreateFile,
  onCreateFolder,
  onMoveFile,
  onRenameNode,
  onDeleteNode,
  databaseSchema,
  isDatabaseBusy,
  onPreviewTable,
}: FileExplorerProps) {
  const [createMode, setCreateMode] = useState<CreateMode | null>(null)
  const [draftName, setDraftName] = useState('')
  const [createError, setCreateError] = useState('')
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<Set<string>>(
    new Set(),
  )
  const [draggedFileId, setDraggedFileId] = useState<string | null>(null)
  const [dropTargetFolderId, setDropTargetFolderId] = useState<string | null>(
    null,
  )
  const [feedback, setFeedback] = useState<OperationFeedback | null>(null)
  const roots = nodes.filter((node) => node.parentId === null)

  const expandFolder = (folderId: string) => {
    setCollapsedFolderIds((currentIds) => {
      const nextIds = new Set(currentIds)
      nextIds.delete(folderId)
      return nextIds
    })
  }

  const beginCreate = (mode: CreateMode) => {
    setCreateMode(mode)
    setDraftName('')
    setCreateError('')
    setFeedback(null)
  }

  const cancelCreate = () => {
    setCreateMode(null)
    setDraftName('')
    setCreateError('')
  }

  const submitCreate = (event: FormEvent) => {
    event.preventDefault()
    if (!createMode) return

    const result =
      createMode === 'file'
        ? onCreateFile(draftName)
        : onCreateFolder(draftName)

    if (!result.ok) {
      setCreateError(result.error)
      return
    }

    if (result.node.parentId) expandFolder(result.node.parentId)
    setFeedback({
      type: 'success',
      message: `Created ${result.node.name}.`,
    })
    cancelCreate()
  }

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') cancelCreate()
  }

  const toggleFolder = (folderId: string) => {
    setCollapsedFolderIds((currentIds) => {
      const nextIds = new Set(currentIds)

      if (nextIds.has(folderId)) nextIds.delete(folderId)
      else nextIds.add(folderId)

      return nextIds
    })
  }

  const handleFileDragStart = (
    event: DragEvent<HTMLButtonElement>,
    fileId: string,
  ) => {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(FILE_DRAG_TYPE, fileId)
    event.dataTransfer.setData('text/plain', fileId)
    setDraggedFileId(fileId)
    setFeedback(null)
  }

  const finishDrag = () => {
    setDraggedFileId(null)
    setDropTargetFolderId(null)
  }

  const handleFolderDragOver = (
    event: DragEvent<HTMLButtonElement>,
    folderId: string,
  ) => {
    if (!draggedFileId) return

    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDropTargetFolderId(folderId)
  }

  const handleFolderDragLeave = (folderId: string) => {
    setDropTargetFolderId((currentId) =>
      currentId === folderId ? null : currentId,
    )
  }

  const handleFolderDrop = (
    event: DragEvent<HTMLButtonElement>,
    folderId: string,
  ) => {
    event.preventDefault()
    const fileId =
      event.dataTransfer.getData(FILE_DRAG_TYPE) || draggedFileId

    if (!fileId) {
      finishDrag()
      return
    }

    const destination = nodes.find((node) => node.id === folderId)
    const result = onMoveFile(fileId, folderId)

    if (!result.ok) {
      setFeedback({ type: 'error', message: result.error })
      finishDrag()
      return
    }

    expandFolder(folderId)
    setFeedback({
      type: 'success',
      message: `Moved ${result.node.name} to ${destination?.name ?? 'folder'}.`,
    })
    finishDrag()
  }

  return (
    <aside className="explorer-pane" id="workspace-files" aria-label="Project explorer">
      <div className="explorer-header">
        <span>Explorer</span>
        <div className="explorer-actions">
          <button
            type="button"
            title="New code file"
            aria-label="New code file"
            onClick={() => beginCreate('file')}
          >
            <FilePlus aria-hidden="true" />
          </button>
          <button
            type="button"
            title="New root folder"
            aria-label="New root folder"
            onClick={() => beginCreate('folder')}
          >
            <FolderPlus aria-hidden="true" />
          </button>
        </div>
      </div>

      {createMode && (
        <form className="create-node-form" onSubmit={submitCreate}>
          <label htmlFor="new-node-name">
            {createMode === 'file' ? 'New code file' : 'New root folder'}
          </label>
          <div className="create-node-row">
            <input
              id="new-node-name"
              autoFocus
              value={draftName}
              placeholder={
                createMode === 'file'
                  ? 'app.py, app.js, app.ts, app.lua, or app.sql'
                  : 'tests'
              }
              aria-invalid={Boolean(createError)}
              aria-describedby={createError ? 'create-node-error' : undefined}
              onChange={(event) => {
                setDraftName(event.target.value)
                setCreateError('')
              }}
              onKeyDown={handleInputKeyDown}
            />
            <button type="submit" title="Create" aria-label="Create">
              <Check aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Cancel"
              aria-label="Cancel"
              onClick={cancelCreate}
            >
              <X aria-hidden="true" />
            </button>
          </div>
          {createError && (
            <span id="create-node-error" className="create-node-error">
              {createError}
            </span>
          )}
        </form>
      )}

      {feedback && (
        <div
          className={`explorer-feedback explorer-feedback--${feedback.type}`}
          role={feedback.type === 'error' ? 'alert' : 'status'}
        >
          {feedback.message}
        </div>
      )}

      <div className="file-tree" role="tree" aria-label="Project files">
        {roots.map((root) => (
          <TreeNode
            key={root.id}
            node={root}
            nodes={nodes}
            collaborators={collaborators}
            selectedFileId={selectedFileId}
            onSelectFile={onSelectFile}
            depth={0}
            collapsedFolderIds={collapsedFolderIds}
            draggedFileId={draggedFileId}
            dropTargetFolderId={dropTargetFolderId}
            onToggleFolder={toggleFolder}
            onFileDragStart={handleFileDragStart}
            onFileDragEnd={finishDrag}
            onFolderDragOver={handleFolderDragOver}
            onFolderDragLeave={handleFolderDragLeave}
            onFolderDrop={handleFolderDrop}
            onRenameNode={onRenameNode}
            onDeleteNode={onDeleteNode}
            onFeedback={setFeedback}
          />
        ))}
      </div>

      <DatabaseExplorer
        schema={databaseSchema}
        isBusy={isDatabaseBusy}
        onPreviewTable={onPreviewTable}
      />
    </aside>
  )
}
