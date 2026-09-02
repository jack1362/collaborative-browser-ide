import type { Awareness } from 'y-protocols/awareness'
import type * as Y from 'yjs'

export type CollaborationStatus =
  | 'connecting'
  | 'connected'
  | 'disconnected'

export type Collaborator = {
  clientId: number
  name: string
  color: string
  isLocal: boolean
  activeFileId: string | null
  activeFilePath: string | null
}

export type CollaborationSession = {
  document: Y.Doc
  nodes: Y.Map<Y.Map<unknown>>
  awareness: Awareness
}

export type EditorCollaborationSession = {
  fileKey: string
  text: Y.Text
  awareness: Awareness
}
