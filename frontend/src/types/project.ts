import type { LanguageId } from './language'

type BaseProjectNode = {
  id: string
  parentId: string | null
  name: string
}

export type ProjectFolder = BaseProjectNode & {
  type: 'folder'
}

export type ProjectFile = BaseProjectNode & {
  type: 'file'
  content: string
  language: LanguageId
}

export type ProjectNode = ProjectFolder | ProjectFile

export type NodeOperationResult =
  | { ok: true; node: ProjectNode }
  | { ok: false; error: string }
