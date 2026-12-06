import { useEffect, useState } from 'react'
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness'
import * as Y from 'yjs'
import type {
  Collaborator,
  CollaborationSession,
  CollaborationStatus,
} from '../types/collaboration'
import type { ProjectNode } from '../types/project'

const DEFAULT_COLLABORATION_SERVER = import.meta.env.DEV
  ? 'ws://127.0.0.1:8000/ws'
  : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`
const COLLABORATION_SERVER =
  import.meta.env.VITE_COLLABORATION_URL || DEFAULT_COLLABORATION_SERVER
const REMOTE_ORIGIN = Symbol('remote-collaboration-update')
const USER_COLORS = ['#34d399', '#38bdf8', '#a78bfa', '#fb7185', '#fbbf24']

type ServerMessage =
  | {
      type: 'sync'
      updates: string[]
      awarenessUpdates: string[]
      initialize: boolean
    }
  | { type: 'document-update'; update: string }
  | { type: 'awareness'; update: string }
  | { type: 'leave'; clientId: number }
  | { type: 'pong' }

type UserIdentity = {
  name: string
  color: string
}

type ActiveFile = {
  id: string
  path: string
}

type CollaborationSnapshot = {
  status: CollaborationStatus
  session: CollaborationSession | null
  participants: Collaborator[]
}

type UseCollaborationOptions = {
  displayName: string
  projectId: string
  initialNodes: ProjectNode[]
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(value: string) {
  const binary = atob(value)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function createSharedNode(node: ProjectNode, sortIndex: number) {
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

function initializeProject(
  document: Y.Doc,
  nodes: Y.Map<Y.Map<unknown>>,
  initialNodes: ProjectNode[],
) {
  document.transact(() => {
    initialNodes.forEach((node, index) => {
      nodes.set(node.id, createSharedNode(node, index))
    })
  }, 'initialize-project')
}

function readParticipants(awareness: Awareness, localClientId: number) {
  return Array.from(awareness.getStates(), ([clientId, state]) => {
    const user = state.user as UserIdentity | undefined
    const activeFile = state.activeFile as ActiveFile | undefined

    return {
      clientId,
      name: user?.name ?? `Guest ${clientId}`,
      color: user?.color ?? USER_COLORS[clientId % USER_COLORS.length],
      isLocal: clientId === localClientId,
      activeFileId: activeFile?.id ?? null,
      activeFilePath: activeFile?.path ?? null,
    }
  }).sort((left, right) => Number(right.isLocal) - Number(left.isLocal))
}

export function useCollaboration({
  displayName,
  projectId,
  initialNodes,
}: UseCollaborationOptions) {
  const [identity] = useState<UserIdentity>(() => ({
    name: displayName,
    color: USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)],
  }))
  const [snapshot, setSnapshot] = useState<CollaborationSnapshot>({
    status: 'connecting',
    session: null,
    participants: [],
  })

  useEffect(() => {
    const document = new Y.Doc()
    const nodes = document.getMap<Y.Map<unknown>>('project-nodes')
    const awareness = new Awareness(document)
    const session: CollaborationSession = { document, nodes, awareness }
    let socket: WebSocket | null = null
    let reconnectTimer: number | undefined
    let heartbeatTimer: number | undefined
    let reconnectAttempt = 0
    let hasConnected = false
    let stopped = false
    const pendingDocumentUpdates: string[] = []

    const send = (message: object) => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(message))
        return true
      }

      return false
    }

    const updateParticipants = () => {
      setSnapshot((current) => ({
        ...current,
        participants: readParticipants(awareness, document.clientID),
      }))
    }

    const handleDocumentUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE_ORIGIN) return

      const encodedUpdate = bytesToBase64(update)
      if (!send({ type: 'document-update', update: encodedUpdate })) {
        pendingDocumentUpdates.push(encodedUpdate)
      }
    }

    const handleAwarenessUpdate = (
      changes: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown,
    ) => {
      updateParticipants()
      if (origin === REMOTE_ORIGIN) return

      const changedClients = [
        ...changes.added,
        ...changes.updated,
        ...changes.removed,
      ]
      send({
        type: 'awareness',
        update: bytesToBase64(
          encodeAwarenessUpdate(awareness, changedClients),
        ),
      })
    }

    document.on('update', handleDocumentUpdate)
    awareness.on('update', handleAwarenessUpdate)
    awareness.setLocalStateField('user', identity)

    const handleMessage = (event: MessageEvent) => {
      const message = JSON.parse(event.data as string) as ServerMessage

      if (message.type === 'sync') {
        for (const update of message.updates) {
          Y.applyUpdate(document, base64ToBytes(update), REMOTE_ORIGIN)
        }
        for (const update of message.awarenessUpdates) {
          applyAwarenessUpdate(
            awareness,
            base64ToBytes(update),
            REMOTE_ORIGIN,
          )
        }

        if (message.initialize && nodes.size === 0) {
          initializeProject(document, nodes, initialNodes)
        }

        if (hasConnected || (message.initialize && nodes.size > 0)) {
          send({
            type: 'document-update',
            update: bytesToBase64(Y.encodeStateAsUpdate(document)),
          })
          pendingDocumentUpdates.length = 0
        } else {
          for (const update of pendingDocumentUpdates) {
            send({ type: 'document-update', update })
          }
          pendingDocumentUpdates.length = 0
        }

        setSnapshot({
          status: 'connected',
          session,
          participants: readParticipants(awareness, document.clientID),
        })

        send({
          type: 'awareness',
          update: bytesToBase64(
            encodeAwarenessUpdate(awareness, [document.clientID]),
          ),
        })
        hasConnected = true
        reconnectAttempt = 0
        return
      }

      if (message.type === 'document-update') {
        Y.applyUpdate(document, base64ToBytes(message.update), REMOTE_ORIGIN)
      } else if (message.type === 'awareness') {
        applyAwarenessUpdate(
          awareness,
          base64ToBytes(message.update),
          REMOTE_ORIGIN,
        )
      } else if (message.type === 'leave') {
        removeAwarenessStates(awareness, [message.clientId], REMOTE_ORIGIN)
      }
    }

    const connect = () => {
      if (stopped) return

      const socketUrl = new URL(COLLABORATION_SERVER)
      socketUrl.searchParams.set('project', projectId)
      socketUrl.searchParams.set('client_id', String(document.clientID))

      setSnapshot((current) => ({
        ...current,
        status: 'connecting',
      }))

      socket = new WebSocket(socketUrl)
      socket.onmessage = handleMessage
      socket.onopen = () => {
        window.clearInterval(heartbeatTimer)
        heartbeatTimer = window.setInterval(() => {
          send({ type: 'ping' })
        }, 25_000)
      }
      socket.onerror = () => socket?.close()
      socket.onclose = () => {
        window.clearInterval(heartbeatTimer)
        if (stopped) return

        setSnapshot((current) => ({
          ...current,
          status: 'disconnected',
          session: hasConnected ? session : null,
          participants: hasConnected ? current.participants : [],
        }))

        const delay = Math.min(1_000 * 2 ** reconnectAttempt, 10_000)
        reconnectAttempt += 1
        reconnectTimer = window.setTimeout(connect, delay)
      }
    }

    connect()

    return () => {
      stopped = true
      window.clearTimeout(reconnectTimer)
      window.clearInterval(heartbeatTimer)
      if (socket) {
        socket.onclose = null
        socket.close()
      }
      awareness.off('update', handleAwarenessUpdate)
      document.off('update', handleDocumentUpdate)
      awareness.destroy()
      document.destroy()
    }
  }, [identity, initialNodes, projectId])

  return { ...snapshot, identity }
}
