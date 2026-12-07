import { setTimeout as delay } from 'node:timers/promises'
import process from 'node:process'

import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
} from 'y-protocols/awareness'
import WebSocket from 'ws'
import * as Y from 'yjs'

const REMOTE_ORIGIN = Symbol('remote-portfolio-demo')
const MAIN_FILE_ID = 'file-main'

const PEOPLE = [
  { name: 'Maya', color: '#34d399' },
  { name: 'Noah', color: '#38bdf8' },
  { name: 'Priya', color: '#a78bfa' },
  { name: 'Eli', color: '#fb7185' },
  { name: 'Sofia', color: '#fbbf24' },
]

const MARKERS = {
  model: '# TODO: define the task model',
  fields: '    # TODO: add task fields',
  progress: '# TODO: calculate sprint progress',
  progressBody: '    # TODO: implement progress calculation',
  data: '# TODO: add sample tasks',
  dashboard: '# TODO: display the dashboard',
  dashboardMath: '    # TODO: calculate completed points',
  dashboardOutput: '    # TODO: print the summary',
  runner: '# TODO: run the dashboard',
}

const WORK_ITEMS = [
  {
    person: 0,
    marker: MARKERS.model,
    code: 'from dataclasses import dataclass\n\n@dataclass(frozen=True)\nclass Task:\n',
  },
  {
    person: 2,
    marker: MARKERS.fields,
    code: '    name: str\n    owner: str\n    completed: bool\n    points: int\n',
  },
  {
    person: 1,
    marker: MARKERS.progress,
    code: 'def completion_rate(tasks: list[Task]) -> float:\n',
  },
  {
    person: 3,
    marker: MARKERS.progressBody,
    code: '    if not tasks:\n        return 0.0\n    return sum(task.complete for task in tasks) / len(tasks)\n',
  },
  {
    person: 4,
    marker: MARKERS.data,
    code: 'TASKS = [\n    Task("Realtime cursors", "Maya", True, 8),\n    Task("WebSocket relay", "Noah", True, 13),\n    Task("Browser runtimes", "Priya", True, 13),\n    Task("Persistence", "Eli", False, 8),\n]\n',
  },
  {
    person: 1,
    marker: MARKERS.dashboard,
    code: 'def print_dashboard(tasks: list[Task]) -> None:\n',
  },
  {
    person: 0,
    marker: MARKERS.dashboardMath,
    code: '    completed = sum(task.points for task in tasks if task.completed)\n',
  },
  {
    person: 3,
    marker: MARKERS.dashboardOutput,
    code: '    print("COLLAB IDE — SPRINT DASHBOARD")\n    print(f"Progress: {completion_rate(tasks):.0%}")\n    print(f"Completed points: {completed}")\n',
  },
  {
    person: 4,
    marker: MARKERS.runner,
    code: 'if __name__ == "__main__":\n    print_dashboard(TASKS)\n',
  },
]

const SKELETON = [
  '# Sprint dashboard',
  '',
  MARKERS.model,
  '',
  MARKERS.fields,
  '',
  MARKERS.progress,
  '',
  MARKERS.progressBody,
  '',
  MARKERS.data,
  '',
  MARKERS.dashboard,
  '',
  MARKERS.dashboardMath,
  '',
  MARKERS.dashboardOutput,
  '',
  MARKERS.runner,
  '',
].join('\n')

function parseArguments(argv) {
  const options = {
    url: 'wss://ide.jacklenhart.com/ws',
    origin: 'https://ide.jacklenhart.com',
    room: 'portfolio-collaboration-demo',
    countdownSeconds: 15,
    characterDelayMs: 95,
    lineDelayMs: 250,
    holdSeconds: 30,
    prepareOnly: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    const value = argv[index + 1]
    if (argument === '--') continue
    if (argument === '--prepare-only') {
      options.prepareOnly = true
      continue
    } else if (argument === '--url') options.url = value
    else if (argument === '--origin') options.origin = value
    else if (argument === '--room') options.room = value
    else if (argument === '--countdown') options.countdownSeconds = Number(value)
    else if (argument === '--character-delay-ms') options.characterDelayMs = Number(value)
    else if (argument === '--line-delay-ms') options.lineDelayMs = Number(value)
    else if (argument === '--hold-seconds') options.holdSeconds = Number(value)
    else throw new Error(`Unknown or incomplete argument: ${argument}`)
    index += 1
  }
  return options
}

function bytesToBase64(bytes) {
  return Buffer.from(bytes).toString('base64')
}

function base64ToBytes(value) {
  return new Uint8Array(Buffer.from(value, 'base64'))
}

function mainFile(document) {
  const node = document.getMap('project-nodes').get(MAIN_FILE_ID)
  if (!(node instanceof Y.Map)) return null
  const content = node.get('content')
  return content instanceof Y.Text ? content : null
}

function seedMainFile(document) {
  const stateVector = Y.encodeStateVector(document)
  const nodes = document.getMap('project-nodes')
  const root = new Y.Map()
  root.set('name', 'collab-project')
  root.set('parentId', null)
  root.set('type', 'folder')
  root.set('sortIndex', 0)
  nodes.set('folder-root', root)

  const source = new Y.Map()
  source.set('name', 'src')
  source.set('parentId', 'folder-root')
  source.set('type', 'folder')
  source.set('sortIndex', 0)
  nodes.set('folder-src', source)

  const main = new Y.Map()
  main.set('name', 'main.py')
  main.set('parentId', 'folder-src')
  main.set('type', 'file')
  main.set('sortIndex', 0)
  main.set('language', 'python')
  main.set('content', new Y.Text())
  nodes.set(MAIN_FILE_ID, main)
  return Y.encodeStateAsUpdate(document, stateVector)
}

function waitFor(predicate, timeoutMs, description) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now()
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer)
        resolve()
      } else if (Date.now() - startedAt > timeoutMs) {
        clearInterval(timer)
        reject(new Error(`Timed out waiting for ${description}`))
      }
    }, 25)
  })
}

function linesOf(code) {
  return code.match(/[^\n]*\n|[^\n]+$/g) ?? []
}

class DemoCollaborator {
  constructor(index, options) {
    this.index = index
    this.options = options
    this.identity = PEOPLE[index]
    this.document = new Y.Doc()
    this.awareness = new Awareness(this.document)
    this.socket = null
    this.connected = false
    this.content = null
    this.pongResolvers = []
  }

  async connect() {
    const url = new URL(this.options.url)
    url.searchParams.set('project', this.options.room)
    url.searchParams.set('client_id', String(this.document.clientID))
    this.socket = new WebSocket(url, { origin: this.options.origin })
    this.socket.on('message', (data) => this.handleMessage(data))
    await waitFor(() => this.connected, 20_000, this.identity.name)
  }

  handleMessage(rawMessage) {
    const message = JSON.parse(rawMessage.toString())
    if (message.type === 'sync') {
      for (const update of message.updates) {
        Y.applyUpdate(this.document, base64ToBytes(update), REMOTE_ORIGIN)
      }
      for (const update of message.awarenessUpdates) {
        applyAwarenessUpdate(this.awareness, base64ToBytes(update), REMOTE_ORIGIN)
      }
      this.content = mainFile(this.document)
      if (!this.content && message.initialize) {
        this.sendDocumentUpdate(seedMainFile(this.document))
        this.content = mainFile(this.document)
      }
      this.awareness.setLocalStateField('user', this.identity)
      this.sendAwareness()
      this.connected = true
    } else if (message.type === 'document-update') {
      Y.applyUpdate(this.document, base64ToBytes(message.update), REMOTE_ORIGIN)
      if (!this.content) this.content = mainFile(this.document)
    } else if (message.type === 'awareness') {
      applyAwarenessUpdate(this.awareness, base64ToBytes(message.update), REMOTE_ORIGIN)
    } else if (message.type === 'pong') {
      this.pongResolvers.shift()?.()
    }
  }

  send(message) {
    this.socket.send(JSON.stringify(message))
  }

  sendDocumentUpdate(update) {
    this.send({ type: 'document-update', update: bytesToBase64(update) })
  }

  sendAwareness() {
    this.send({
      type: 'awareness',
      update: bytesToBase64(encodeAwarenessUpdate(this.awareness, [this.document.clientID])),
    })
  }

  async flush() {
    const pong = new Promise((resolve) => this.pongResolvers.push(resolve))
    this.send({ type: 'ping' })
    await Promise.race([
      pong,
      delay(5_000).then(() => { throw new Error(`Ping timed out for ${this.identity.name}`) }),
    ])
  }

  sendLocalChange(stateVector) {
    this.sendDocumentUpdate(Y.encodeStateAsUpdate(this.document, stateVector))
  }

  setCursorPosition(cursor) {
    this.awareness.setLocalStateField('activeFile', {
      id: MAIN_FILE_ID,
      path: 'collab-project/src/main.py',
    })
    this.awareness.setLocalStateField('selection', { anchor: cursor, head: cursor })
    this.sendAwareness()
  }

  async replaceAll(text) {
    await waitFor(() => this.content !== null, 10_000, 'src/main.py')
    const stateVector = Y.encodeStateVector(this.document)
    this.document.transact(() => {
      this.content.delete(0, this.content.length)
      this.content.insert(0, text)
    })
    this.sendLocalChange(stateVector)
    await this.flush()
  }

  close() {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.close(1000)
    this.awareness.destroy()
    this.document.destroy()
  }
}

async function typeLine(state, director, cursorClient, options) {
  const line = state.lines[state.lineIndex]
  state.lineIndex += 1

  for (const character of line) {
    const markerOffset = director.content.toString().indexOf(state.marker)
    if (markerOffset < 0) throw new Error(`${state.marker} disappeared`)
    const offset = markerOffset + state.marker.length + 1 + state.written
    const stateVector = Y.encodeStateVector(director.document)
    director.content.insert(offset, character)
    director.sendLocalChange(stateVector)
    state.written += 1

    const cursor = Y.createRelativePositionFromTypeIndex(director.content, offset + 1)
    cursorClient.setCursorPosition(cursor)
    if (options.characterDelayMs > 0) {
      await delay(options.characterDelayMs + Math.floor(Math.random() * 60))
    }
  }
}

async function removeMarker(state, director) {
  const offset = director.content.toString().indexOf(state.marker)
  if (offset < 0) return
  const stateVector = Y.encodeStateVector(director.document)
  director.content.delete(offset, state.marker.length + 1)
  director.sendLocalChange(stateVector)
}

async function typeCollaboratively(clients, options) {
  const director = clients[0]
  const states = WORK_ITEMS.map((item) => ({
    ...item,
    lineIndex: 0,
    lines: linesOf(item.code),
    written: 0,
  }))

  while (states.some((state) => state.lineIndex < state.lines.length)) {
    const available = states.filter((state) => state.lineIndex < state.lines.length)
    const first = available[Math.floor(Math.random() * available.length)]
    const secondChoices = available.filter((state) => state !== first && state.person !== first.person)
    const selected = secondChoices.length > 0
      ? [first, secondChoices[Math.floor(Math.random() * secondChoices.length)]]
      : [first]

    await Promise.all(
      selected.map((state) => typeLine(state, director, clients[state.person], options)),
    )
    await director.flush()
    await waitFor(
      () => clients.every((client) => client.content.toString() === clients[0].content.toString()),
      5_000,
      'all five documents to converge',
    )

    const completed = selected.filter((state) => state.lineIndex === state.lines.length)
    for (const state of completed) await removeMarker(state, director)
    if (completed.length > 0) {
      await director.flush()
      await waitFor(
        () => clients.every((client) => client.content.toString() === clients[0].content.toString()),
        5_000,
        'marker removal to converge',
      )
    }
    if (options.lineDelayMs > 0) {
      await delay(options.lineDelayMs + Math.floor(Math.random() * 700))
    }
  }
}

async function correctTypo(director, cursorClient, options) {
  const typo = 'task.complete for'
  const offset = director.content.toString().indexOf(typo)
  if (offset < 0) throw new Error('The intentional typo was not found')
  const wordOffset = offset + 'task.'.length
  cursorClient.setCursorPosition(
    Y.createRelativePositionFromTypeIndex(director.content, wordOffset + 'complete'.length),
  )
  await delay(options.lineDelayMs > 0 ? 600 : 0)

  for (let remaining = 'complete'.length; remaining > 0; remaining -= 1) {
    const stateVector = Y.encodeStateVector(director.document)
    director.content.delete(wordOffset + remaining - 1, 1)
    director.sendLocalChange(stateVector)
    cursorClient.setCursorPosition(
      Y.createRelativePositionFromTypeIndex(director.content, wordOffset + remaining - 1),
    )
    if (options.characterDelayMs > 0) await delay(options.characterDelayMs + 30)
  }
  await director.flush()

  for (let index = 0; index < 'completed'.length; index += 1) {
    const stateVector = Y.encodeStateVector(director.document)
    director.content.insert(wordOffset + index, 'completed'[index])
    director.sendLocalChange(stateVector)
    cursorClient.setCursorPosition(
      Y.createRelativePositionFromTypeIndex(director.content, wordOffset + index + 1),
    )
    if (options.characterDelayMs > 0) await delay(options.characterDelayMs + 35)
  }
  await director.flush()
}

function expectedProgram() {
  let text = SKELETON
  for (const item of WORK_ITEMS) {
    const placeholder = text.includes(`${item.marker}\n\n`)
      ? `${item.marker}\n\n`
      : `${item.marker}\n`
    const replacement = placeholder.endsWith('\n\n') ? `${item.code}\n` : item.code
    text = text.replace(placeholder, replacement)
  }
  return text.replace('task.complete for', 'task.completed for')
}

async function main() {
  const options = parseArguments(process.argv.slice(2))
  console.log(`Room: https://ide.jacklenhart.com/?project=${options.room}&invite=1`)
  const clients = PEOPLE.map((_, index) => new DemoCollaborator(index, options))
  try {
    if (options.prepareOnly) {
      console.log('Preparing the room before any browser joins...')
      await clients[0].connect()
      await clients[0].replaceAll(SKELETON)
      console.log('Room prepared. It is now safe to open the printed link.')
      return
    }

    for (let index = 0; index < clients.length; index += 1) {
      await clients[index].connect()
      await delay(120)
    }
    if (clients[0].content.toString() !== SKELETON) {
      throw new Error('This room was not cleanly prepared; use a fresh room ID')
    }
    console.log('All 5 collaborators are online in src/main.py.')
    for (let seconds = options.countdownSeconds; seconds > 0; seconds -= 1) {
      console.log(`Collaborative typing begins in ${seconds}...`)
      await delay(1_000)
    }
    await typeCollaboratively(clients, options)
    console.log('Priya noticed task.complete and is correcting it...')
    await correctTypo(clients[0], clients[2], options)
    await waitFor(
      () => clients.every((client) => client.content.toString() === clients[0].content.toString()),
      5_000,
      'correction to converge',
    )
    if (clients[0].content.toString() !== expectedProgram()) {
      const actual = clients[0].content.toString()
      const expected = expectedProgram()
      const firstDifference = [...actual].findIndex((character, index) => character !== expected[index])
      console.error(`First mismatch at character ${firstDifference}`)
      console.error(`Actual: ${JSON.stringify(actual.slice(Math.max(0, firstDifference - 40), firstDifference + 80))}`)
      console.error(`Expected: ${JSON.stringify(expected.slice(Math.max(0, firstDifference - 40), firstDifference + 80))}`)
      throw new Error('Final collaboration result did not match the valid program')
    }
    const verifier = new DemoCollaborator(0, options)
    await verifier.connect()
    if (verifier.content.toString() !== expectedProgram()) {
      verifier.close()
      throw new Error('A fresh client did not receive the exact final program')
    }
    verifier.close()
    console.log('Valid program complete. Keeping everyone online for the final shot.')
    await delay(options.holdSeconds * 1_000)
  } finally {
    for (const client of clients) client.close()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
