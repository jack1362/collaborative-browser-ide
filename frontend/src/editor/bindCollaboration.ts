import type { Monaco } from '@monaco-editor/react'
import type { editor as MonacoEditor } from 'monaco-editor'
import type { Awareness } from 'y-protocols/awareness'
import * as Y from 'yjs'

const LOCAL_EDITOR_ORIGIN = Symbol('local-monaco-edit')

type RemoteSelection = {
  anchor: Y.RelativePosition
  head: Y.RelativePosition
}

type BindCollaborationOptions = {
  text: Y.Text
  awareness: Awareness
  editor: MonacoEditor.IStandaloneCodeEditor
  monaco: Monaco
}

export function bindCollaboration({
  text,
  awareness,
  editor,
  monaco,
}: BindCollaborationOptions) {
  const model = editor.getModel()
  if (!model) return () => undefined

  let decorationIds: string[] = []
  let applyingSharedChange = false

  const renderRemoteCursors = () => {
    const decorations: MonacoEditor.IModelDeltaDecoration[] = []

    awareness.getStates().forEach((state, clientId) => {
      if (clientId === text.doc?.clientID) return

      const selection = state.selection as RemoteSelection | undefined
      if (!selection) return

      const anchor = Y.createAbsolutePositionFromRelativePosition(
        selection.anchor,
        text.doc!,
      )
      const head = Y.createAbsolutePositionFromRelativePosition(
        selection.head,
        text.doc!,
      )

      if (!anchor || !head || anchor.type !== text || head.type !== text) return

      const startOffset = Math.min(anchor.index, head.index)
      const endOffset = Math.max(anchor.index, head.index)
      const start = model.getPositionAt(startOffset)
      const end = model.getPositionAt(endOffset)

      decorations.push({
        range: new monaco.Range(
          start.lineNumber,
          start.column,
          end.lineNumber,
          end.column,
        ),
        options: {
          className: `yRemoteSelection yRemoteSelection-${clientId}`,
          afterContentClassName: `yRemoteSelectionHead yRemoteSelectionHead-${clientId}`,
        },
      })
    })

    decorationIds = editor.deltaDecorations(decorationIds, decorations)
  }

  const handleSharedTextChange = (
    event: Y.YTextEvent,
    transaction: Y.Transaction,
  ) => {
    if (transaction.origin === LOCAL_EDITOR_ORIGIN) {
      renderRemoteCursors()
      return
    }

    let offset = 0
    applyingSharedChange = true

    try {
      for (const operation of event.delta) {
        if (operation.retain !== undefined) {
          offset += operation.retain
        } else if (operation.insert !== undefined) {
          const position = model.getPositionAt(offset)
          const insertedText = String(operation.insert)
          model.applyEdits([
            {
              range: new monaco.Range(
                position.lineNumber,
                position.column,
                position.lineNumber,
                position.column,
              ),
              text: insertedText,
            },
          ])
          offset += insertedText.length
        } else if (operation.delete !== undefined) {
          const start = model.getPositionAt(offset)
          const end = model.getPositionAt(offset + operation.delete)
          model.applyEdits([
            {
              range: new monaco.Range(
                start.lineNumber,
                start.column,
                end.lineNumber,
                end.column,
              ),
              text: '',
            },
          ])
        }
      }

      // Monaco and Yjs must never be allowed to drift. A controlled React
      // render or a burst of remote operations can otherwise leave Monaco
      // with a partial view that its change listener writes back into Yjs.
      const sharedValue = text.toString()
      if (model.getValue() !== sharedValue) {
        model.setValue(sharedValue)
      }
    } finally {
      applyingSharedChange = false
    }

    renderRemoteCursors()
  }

  if (model.getValue() !== text.toString()) {
    model.setValue(text.toString())
  }

  text.observe(handleSharedTextChange)

  const contentSubscription = model.onDidChangeContent((event) => {
    if (applyingSharedChange) return

    text.doc?.transact(() => {
      for (const change of [...event.changes].sort(
        (left, right) => right.rangeOffset - left.rangeOffset,
      )) {
        text.delete(change.rangeOffset, change.rangeLength)
        text.insert(change.rangeOffset, change.text)
      }
    }, LOCAL_EDITOR_ORIGIN)
  })

  const cursorSubscription = editor.onDidChangeCursorSelection((event) => {
    let anchorOffset = model.getOffsetAt(event.selection.getStartPosition())
    let headOffset = model.getOffsetAt(event.selection.getEndPosition())

    if (event.selection.getDirection() === monaco.SelectionDirection.RTL) {
      ;[anchorOffset, headOffset] = [headOffset, anchorOffset]
    }

    awareness.setLocalStateField('selection', {
      anchor: Y.createRelativePositionFromTypeIndex(text, anchorOffset),
      head: Y.createRelativePositionFromTypeIndex(text, headOffset),
    })
  })

  awareness.on('change', renderRemoteCursors)
  renderRemoteCursors()

  return () => {
    contentSubscription.dispose()
    cursorSubscription.dispose()
    text.unobserve(handleSharedTextChange)
    awareness.off('change', renderRemoteCursors)
    decorationIds = editor.deltaDecorations(decorationIds, [])
  }
}
