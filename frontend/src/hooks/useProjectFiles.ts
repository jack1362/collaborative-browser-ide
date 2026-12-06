import { useEffect, useMemo, useState } from 'react'
import * as Y from 'yjs'
import { STARTER_FILE_ID } from '../data/starterProject'
import {
  getLanguageForFileName,
  isLanguageId,
  supportedExtensionsLabel,
} from '../languages/languageRegistry'
import type {
  CollaborationSession,
  EditorCollaborationSession,
} from '../types/collaboration'
import type {
  NodeOperationResult,
  ProjectFile,
  ProjectNode,
} from '../types/project'
import type { RuntimeFile } from '../types/execution'

function readProjectNodes(nodes: Y.Map<Y.Map<unknown>>) {
  const projectNodes: Array<ProjectNode & { sortIndex: number }> = []

  nodes.forEach((sharedNode, id) => {
    const name = sharedNode.get('name')
    const parentId = sharedNode.get('parentId')
    const type = sharedNode.get('type')
    const sortIndex = sharedNode.get('sortIndex')

    if (
      typeof name !== 'string' ||
      (parentId !== null && typeof parentId !== 'string') ||
      (type !== 'file' && type !== 'folder')
    ) {
      return
    }

    if (type === 'folder') {
      projectNodes.push({
        id,
        parentId,
        name,
        type,
        sortIndex: typeof sortIndex === 'number' ? sortIndex : 0,
      })
      return
    }

    const content = sharedNode.get('content')
    const storedLanguage = sharedNode.get('language')
    const language = isLanguageId(storedLanguage)
      ? storedLanguage
      : getLanguageForFileName(name)?.id
    if (!(content instanceof Y.Text)) return
    if (!language) return

    projectNodes.push({
      id,
      parentId,
      name,
      type,
      language,
      content: content.toString(),
      sortIndex: typeof sortIndex === 'number' ? sortIndex : 0,
    })
  })

  return projectNodes
    .sort((left, right) => left.sortIndex - right.sortIndex)
    .map(({ sortIndex: _sortIndex, ...node }) => node)
}

function findFile(nodes: ProjectNode[], fileId: string) {
  const node = nodes.find((candidate) => candidate.id === fileId)

  if (!node || node.type !== 'file') {
    throw new Error(`File not found: ${fileId}`)
  }

  return node
}

function buildPath(nodes: ProjectNode[], file: ProjectFile) {
  const segments = [file.name]
  let parentId = file.parentId

  while (parentId) {
    const parent = nodes.find((node) => node.id === parentId)
    if (!parent) break

    segments.unshift(parent.name)
    parentId = parent.parentId
  }

  return segments.join('/')
}

function buildRuntimePath(nodes: ProjectNode[], file: ProjectFile) {
  const [, ...relativeSegments] = buildPath(nodes, file).split('/')
  return relativeSegments.join('/')
}

function validateName(name: string) {
  if (!name) return 'Enter a name.'
  if (name === '.' || name === '..') return 'Choose a different name.'
  if (/[\\/]/.test(name)) return 'Names cannot contain / or \\.'
  return null
}

function hasSiblingWithName(
  nodes: ProjectNode[],
  parentId: string | null,
  name: string,
  ignoredNodeId?: string,
) {
  return nodes.some(
    (node) =>
      node.id !== ignoredNodeId &&
      node.parentId === parentId &&
      node.name.toLowerCase() === name.toLowerCase(),
  )
}

function collectSubtreeIds(nodes: ProjectNode[], rootId: string) {
  const subtreeIds = new Set([rootId])
  let foundChild = true

  while (foundChild) {
    foundChild = false

    for (const node of nodes) {
      if (
        node.parentId &&
        subtreeIds.has(node.parentId) &&
        !subtreeIds.has(node.id)
      ) {
        subtreeIds.add(node.id)
        foundChild = true
      }
    }
  }

  return subtreeIds
}

function newId(prefix: 'file' | 'folder') {
  return `${prefix}-${crypto.randomUUID()}`
}

function createSharedNode(
  node: ProjectNode,
  sortIndex: number,
): Y.Map<unknown> {
  const sharedNode = new Y.Map<unknown>()
  sharedNode.set('name', node.name)
  sharedNode.set('parentId', node.parentId)
  sharedNode.set('type', node.type)
  sharedNode.set('sortIndex', sortIndex)

  if (node.type === 'file') {
    sharedNode.set('language', node.language)
    const content = new Y.Text()
    content.insert(0, node.content)
    sharedNode.set('content', content)
  }

  return sharedNode
}

export function useProjectFiles(session: CollaborationSession) {
  const [nodes, setNodes] = useState<ProjectNode[]>(() =>
    readProjectNodes(session.nodes),
  )
  const [selectedFileId, setSelectedFileId] = useState(() => {
    const initialNodes = readProjectNodes(session.nodes)
    const starterFile = initialNodes.find(
      (node) => node.id === STARTER_FILE_ID && node.type === 'file',
    )
    const firstFile = initialNodes.find((node) => node.type === 'file')
    if (!firstFile) throw new Error('The shared project contains no files.')
    return starterFile?.id ?? firstFile.id
  })

  useEffect(() => {
    const updateNodes = () => setNodes(readProjectNodes(session.nodes))
    session.nodes.observeDeep(updateNodes)

    return () => session.nodes.unobserveDeep(updateNodes)
  }, [session.nodes])

  const selectedFile = useMemo(() => {
    const selectedNode = nodes.find((node) => node.id === selectedFileId)
    if (selectedNode?.type === 'file') return selectedNode

    const firstFile = nodes.find((node) => node.type === 'file')
    if (!firstFile) throw new Error('The shared project contains no files.')
    return firstFile
  }, [nodes, selectedFileId])

  const selectedFilePath = useMemo(
    () => buildPath(nodes, selectedFile),
    [nodes, selectedFile],
  )

  const selectedRuntimePath = useMemo(
    () => buildRuntimePath(nodes, selectedFile),
    [nodes, selectedFile],
  )

  const runtimeFiles = useMemo<RuntimeFile[]>(
    () =>
      nodes
        .filter((node): node is ProjectFile => node.type === 'file')
        .map((file) => ({
          path: buildRuntimePath(nodes, file),
          content: file.content,
        })),
    [nodes],
  )

  const selectedText = useMemo(() => {
    const content = session.nodes.get(selectedFile.id)?.get('content')
    if (!(content instanceof Y.Text)) {
      throw new Error(`Shared text not found: ${selectedFile.id}`)
    }
    return content
  }, [selectedFile.id, session.nodes])

  const editorSession = useMemo<EditorCollaborationSession>(
    () => ({
      fileKey: selectedFilePath,
      text: selectedText,
      awareness: session.awareness,
    }),
    [selectedFilePath, selectedText, session.awareness],
  )

  useEffect(() => {
    session.awareness.setLocalStateField('activeFile', {
      id: selectedFile.id,
      path: selectedFilePath,
    })
    session.awareness.setLocalStateField('selection', null)
  }, [selectedFile.id, selectedFilePath, session.awareness])

  const selectFile = (fileId: string) => {
    findFile(nodes, fileId)
    setSelectedFileId(fileId)
  }

  const createFile = (requestedName: string): NodeOperationResult => {
    const trimmedName = requestedName.trim()
    const nameError = validateName(trimmedName)
    if (nameError) return { ok: false, error: nameError }

    const fileName = trimmedName.includes('.')
      ? trimmedName
      : `${trimmedName}.py`

    const language = getLanguageForFileName(fileName)
    if (!language) {
      return {
        ok: false,
        error: `Files must end in ${supportedExtensionsLabel()} for now.`,
      }
    }

    const parentId = selectedFile.parentId
    if (hasSiblingWithName(nodes, parentId, fileName)) {
      return { ok: false, error: 'That name already exists here.' }
    }

    const file: ProjectFile = {
      id: newId('file'),
      parentId,
      name: fileName,
      type: 'file',
      language: language.id,
      content: '',
    }

    session.document.transact(() => {
      session.nodes.set(file.id, createSharedNode(file, nodes.length))
    }, 'create-file')
    setSelectedFileId(file.id)
    return { ok: true, node: file }
  }

  const createFolder = (requestedName: string): NodeOperationResult => {
    const folderName = requestedName.trim()
    const nameError = validateName(folderName)
    if (nameError) return { ok: false, error: nameError }

    const root = nodes.find(
      (node) => node.parentId === null && node.type === 'folder',
    )

    if (!root) return { ok: false, error: 'Project root not found.' }
    if (hasSiblingWithName(nodes, root.id, folderName)) {
      return { ok: false, error: 'That name already exists here.' }
    }

    const folder: ProjectNode = {
      id: newId('folder'),
      parentId: root.id,
      name: folderName,
      type: 'folder',
    }

    session.document.transact(() => {
      session.nodes.set(folder.id, createSharedNode(folder, nodes.length))
    }, 'create-folder')
    return { ok: true, node: folder }
  }

  const moveFile = (
    fileId: string,
    targetFolderId: string,
  ): NodeOperationResult => {
    const file = nodes.find((node) => node.id === fileId)
    const targetFolder = nodes.find((node) => node.id === targetFolderId)

    if (!file || file.type !== 'file') {
      return { ok: false, error: 'The dragged file was not found.' }
    }
    if (!targetFolder || targetFolder.type !== 'folder') {
      return { ok: false, error: 'The destination folder was not found.' }
    }
    if (file.parentId === targetFolder.id) return { ok: true, node: file }
    if (hasSiblingWithName(nodes, targetFolder.id, file.name)) {
      return {
        ok: false,
        error: `${targetFolder.name} already contains ${file.name}.`,
      }
    }

    const movedFile: ProjectFile = {
      ...file,
      parentId: targetFolder.id,
    }
    session.nodes.get(file.id)?.set('parentId', targetFolder.id)
    return { ok: true, node: movedFile }
  }

  const renameNode = (
    nodeId: string,
    requestedName: string,
  ): NodeOperationResult => {
    const node = nodes.find((candidate) => candidate.id === nodeId)
    if (!node) return { ok: false, error: 'That item no longer exists.' }
    if (node.parentId === null) {
      return { ok: false, error: 'The project root cannot be renamed.' }
    }

    const trimmedName = requestedName.trim()
    const nameError = validateName(trimmedName)
    if (nameError) return { ok: false, error: nameError }

    const nextName =
      node.type === 'file' && !trimmedName.includes('.')
        ? `${trimmedName}.py`
        : trimmedName

    const nextLanguage =
      node.type === 'file' ? getLanguageForFileName(nextName) : null
    if (node.type === 'file' && !nextLanguage) {
      return {
        ok: false,
        error: `Files must end in ${supportedExtensionsLabel()} for now.`,
      }
    }
    if (hasSiblingWithName(nodes, node.parentId, nextName, node.id)) {
      return { ok: false, error: 'That name already exists here.' }
    }

    const renamedNode =
      node.type === 'file' && nextLanguage
        ? { ...node, name: nextName, language: nextLanguage.id }
        : { ...node, name: nextName }
    session.document.transact(() => {
      const sharedNode = session.nodes.get(node.id)
      sharedNode?.set('name', nextName)
      if (node.type === 'file' && nextLanguage) {
        sharedNode?.set('language', nextLanguage.id)
      }
    }, 'rename-node')
    return { ok: true, node: renamedNode }
  }

  const deleteNode = (nodeId: string): NodeOperationResult => {
    const node = nodes.find((candidate) => candidate.id === nodeId)
    if (!node) return { ok: false, error: 'That item no longer exists.' }
    if (node.parentId === null) {
      return { ok: false, error: 'The project root cannot be deleted.' }
    }

    const deletedIds = collectSubtreeIds(nodes, node.id)
    const remainingFiles = nodes.filter(
      (candidate) =>
        candidate.type === 'file' && !deletedIds.has(candidate.id),
    )

    if (remainingFiles.length === 0) {
      return {
        ok: false,
        error: 'Keep at least one code file in the project.',
      }
    }

    if (deletedIds.has(selectedFileId)) {
      setSelectedFileId(remainingFiles[0].id)
    }

    session.document.transact(() => {
      deletedIds.forEach((id) => session.nodes.delete(id))
    }, 'delete-node')
    return { ok: true, node }
  }

  return {
    nodes,
    selectedFile,
    selectedFileId: selectedFile.id,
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
  }
}
