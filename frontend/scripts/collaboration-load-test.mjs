import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import process from 'node:process'

import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
} from 'y-protocols/awareness'
import WebSocket from 'ws'
import * as Y from 'yjs'

const COLORS = ['#34d399', '#38bdf8', '#a78bfa', '#fb7185', '#fbbf24']
const REMOTE_ORIGIN = Symbol('remote-load-test-update')

function parseArguments(argv) {
  const options = {
    url: 'ws://127.0.0.1:8000/ws',
    origin: 'http://localhost:8080',
    clients: [10, 25, 50, 75, 100],
    messages: 10,
    intervalMs: 200,
    connectDelayMs: 20,
    timeoutMs: 10_000,
    demoSeconds: 0,
    demoEditors: 5,
    room: '',
  }

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    const value = argv[index + 1]

    if (argument === '--') {
      continue
    } else if (argument === '--url') options.url = value
    else if (argument === '--origin') options.origin = value
    else if (argument === '--clients') {
      options.clients = value.split(',').map(Number)
    } else if (argument === '--messages') options.messages = Number(value)
    else if (argument === '--interval-ms') options.intervalMs = Number(value)
    else if (argument === '--connect-delay-ms') {
      options.connectDelayMs = Number(value)
    } else if (argument === '--timeout-ms') options.timeoutMs = Number(value)
    else if (argument === '--demo-seconds') {
      options.demoSeconds = Number(value)
    } else if (argument === '--demo-editors') {
      options.demoEditors = Number(value)
    } else if (argument === '--room') options.room = value
    else if (argument === '--help') {
      printHelp()
      process.exit(0)
    } else {
      throw new Error(`Unknown or incomplete argument: ${argument}`)
    }

    index += 1
  }

  if (
    options.clients.length === 0 ||
    options.clients.some((count) => !Number.isInteger(count) || count < 2)
  ) {
    throw new Error('--clients must contain integers greater than 1')
  }
  if (!Number.isInteger(options.messages) || options.messages < 1) {
    throw new Error('--messages must be a positive integer')
  }

  return options
}

function printHelp() {
  console.log(`Collaboration WebSocket load test

Usage:
  pnpm load-test -- [options]

Options:
  --url URL                 WebSocket endpoint (default: ws://127.0.0.1:8000/ws)
  --origin URL              Origin header accepted by the backend
  --clients LIST            Comma-separated room sizes (default: 10,25,50,75,100)
  --messages NUMBER         Measured edits per room size (default: 10)
  --interval-ms NUMBER      Delay between measured edits (default: 200)
  --connect-delay-ms NUMBER Delay between client connections (default: 20)
  --timeout-ms NUMBER       Per-stage timeout (default: 10000)
  --room NAME               Fixed room name; required for visible demo mode
  --demo-seconds NUMBER     Keep bots visible and move their cursors for N seconds
  --demo-editors NUMBER     Bots that also append visible edits (default: 5)
  --help                    Show this message

Visible demo:
  Open https://ide.jacklenhart.com/?project=ROOM first, then run one client count
  with --room ROOM --demo-seconds 60. Bots appear as named collaborators, move
  their cursors, and a small subset appends labeled edits to the open file.`)
}

function bytesToBase64(bytes) {
  return Buffer.from(bytes).toString('base64')
}

function base64ToBytes(value) {
  return new Uint8Array(Buffer.from(value, 'base64'))
}

function percentile(values, percentileValue) {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  const index = Math.ceil((percentileValue / 100) * sorted.length) - 1
  return sorted[Math.max(0, index)]
}

function waitFor(predicate, timeoutMs, description) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now()
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer)
        resolve()
      } else if (Date.now() - startedAt >= timeoutMs) {
        clearInterval(timer)
        reject(new Error(`Timed out waiting for ${description}`))
      }
    }, 20)
  })
}

function findDemoFile(document) {
  const nodes = document.getMap('project-nodes')
  for (const [id, node] of nodes.entries()) {
    if (!(node instanceof Y.Map) || node.get('type') !== 'file') continue
    const content = node.get('content')
    if (!(content instanceof Y.Text)) continue
    return {
      content,
      id,
      language: String(node.get('language') ?? ''),
      path: String(node.get('name') ?? id),
    }
  }
  return null
}

function seedDemoProject(document) {
  const stateVector = Y.encodeStateVector(document)
  const nodes = document.getMap('project-nodes')
  const node = new Y.Map()
  const content = new Y.Text()
  content.insert(
    0,
    [
      '# Live collaboration load test',
      '# Watch the participant count, cursors, and edits.',
      '',
      'print("Collab IDE load-test room")',
      '',
    ].join('\n'),
  )
  node.set('name', 'load_test.py')
  node.set('parentId', null)
  node.set('type', 'file')
  node.set('sortIndex', 0)
  node.set('language', 'python')
  node.set('content', content)
  nodes.set('load-test-file', node)
  return Y.encodeStateAsUpdate(document, stateVector)
}

function visibleRoomUrl(options) {
  const url = new URL(options.url)
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
  url.pathname = '/'
  url.search = ''
  url.searchParams.set('project', options.room)
  url.searchParams.set('invite', '1')
  return url.toString()
}

class LoadClient {
  constructor({ index, options, room, onDelivery }) {
    this.index = index
    this.options = options
    this.room = room
    this.onDelivery = onDelivery
    this.document = new Y.Doc()
    this.awareness = new Awareness(this.document)
    this.events = this.document.getMap('load-test-events')
    this.socket = null
    this.connected = false
    this.errors = []
    this.demoFile = null

    this.events.observe((event, transaction) => {
      if (transaction.origin !== REMOTE_ORIGIN) return
      const receivedAt = performance.now()
      for (const eventId of event.keysChanged) {
        const payload = this.events.get(eventId)
        if (payload && payload.sender !== this.index) {
          this.onDelivery(eventId, this.index, receivedAt - payload.sentAt)
        }
      }
    })
  }

  async connect() {
    const socketUrl = new URL(this.options.url)
    socketUrl.searchParams.set('project', this.room)
    socketUrl.searchParams.set('client_id', String(this.document.clientID))

    this.socket = new WebSocket(socketUrl, { origin: this.options.origin })
    this.socket.on('message', (data) => this.handleMessage(data))
    this.socket.on('error', (error) => this.errors.push(error.message))
    this.socket.on('close', (code) => {
      this.connected = false
      if (code !== 1000 && code !== 1005) {
        this.errors.push(`socket closed with code ${code}`)
      }
    })

    await waitFor(
      () => this.connected || this.errors.length > 0,
      this.options.timeoutMs,
      `client ${this.index + 1} to connect`,
    )
    if (!this.connected) {
      throw new Error(this.errors.at(-1) ?? 'connection failed')
    }
  }

  handleMessage(rawMessage) {
    const message = JSON.parse(rawMessage.toString())

    if (message.type === 'sync') {
      for (const update of message.updates) {
        Y.applyUpdate(this.document, base64ToBytes(update), REMOTE_ORIGIN)
      }
      for (const update of message.awarenessUpdates) {
        applyAwarenessUpdate(
          this.awareness,
          base64ToBytes(update),
          REMOTE_ORIGIN,
        )
      }

      if (
        this.options.demoSeconds > 0 &&
        message.initialize &&
        this.document.getMap('project-nodes').size === 0
      ) {
        this.send({
          type: 'document-update',
          update: bytesToBase64(seedDemoProject(this.document)),
        })
      }

      this.awareness.setLocalStateField('user', {
        name: `Load Bot ${String(this.index + 1).padStart(3, '0')}`,
        color: COLORS[this.index % COLORS.length],
      })
      this.sendAwareness()
      this.demoFile = findDemoFile(this.document)
      this.connected = true
      return
    }

    if (message.type === 'document-update') {
      Y.applyUpdate(
        this.document,
        base64ToBytes(message.update),
        REMOTE_ORIGIN,
      )
      if (!this.demoFile) this.demoFile = findDemoFile(this.document)
    } else if (message.type === 'awareness') {
      applyAwarenessUpdate(
        this.awareness,
        base64ToBytes(message.update),
        REMOTE_ORIGIN,
      )
    }
  }

  send(message) {
    if (this.socket?.readyState !== WebSocket.OPEN) {
      throw new Error(`client ${this.index + 1} is not connected`)
    }
    this.socket.send(JSON.stringify(message))
  }

  sendAwareness() {
    this.send({
      type: 'awareness',
      update: bytesToBase64(
        encodeAwarenessUpdate(this.awareness, [this.document.clientID]),
      ),
    })
  }

  publishMeasuredEdit(eventId) {
    const stateVector = Y.encodeStateVector(this.document)
    this.document.transact(() => {
      this.events.set(eventId, {
        sender: this.index,
        sentAt: performance.now(),
      })
    })
    const update = Y.encodeStateAsUpdate(this.document, stateVector)
    this.send({ type: 'document-update', update: bytesToBase64(update) })
  }

  appendDemoEdit(step) {
    if (!this.demoFile || this.index >= this.options.demoEditors) return false
    const commentPrefix = {
      javascript: '//',
      lua: '--',
      python: '#',
      sql: '--',
      typescript: '//',
    }[this.demoFile.language] ?? '//'
    const botNumber = String(this.index + 1).padStart(3, '0')
    const line = `\n${commentPrefix} Load Bot ${botNumber} edit ${step}`
    const stateVector = Y.encodeStateVector(this.document)
    this.demoFile.content.insert(this.demoFile.content.length, line)
    const update = Y.encodeStateAsUpdate(this.document, stateVector)
    this.send({ type: 'document-update', update: bytesToBase64(update) })
    return true
  }

  moveDemoCursor(step) {
    if (!this.demoFile) return false
    const length = this.demoFile.content.length
    const offset = length === 0 ? 0 : (step + this.index * 7) % (length + 1)
    const position = Y.createRelativePositionFromTypeIndex(
      this.demoFile.content,
      offset,
    )
    this.awareness.setLocalStateField('activeFile', {
      id: this.demoFile.id,
      path: this.demoFile.path,
    })
    this.awareness.setLocalStateField('selection', {
      anchor: position,
      head: position,
    })
    this.sendAwareness()
    return true
  }

  close() {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.close(1000)
    this.awareness.destroy()
    this.document.destroy()
  }
}

async function runRoom(options, clientCount, room) {
  const deliveries = new Map()
  const latencies = []
  const clients = []
  const connectedAt = performance.now()

  const onDelivery = (eventId, clientIndex, latency) => {
    const recipients = deliveries.get(eventId)
    if (!recipients || recipients.has(clientIndex)) return
    recipients.add(clientIndex)
    latencies.push(latency)
  }

  try {
    for (let index = 0; index < clientCount; index += 1) {
      const client = new LoadClient({ index, options, room, onDelivery })
      clients.push(client)
      await client.connect()
      if (options.connectDelayMs > 0) await delay(options.connectDelayMs)
    }

    const connectionMs = performance.now() - connectedAt
    await delay(500)

    for (let index = 0; index < options.messages; index += 1) {
      const sender = clients[index % clients.length]
      const eventId = `${room}:${index}:${randomUUID()}`
      deliveries.set(eventId, new Set())
      sender.publishMeasuredEdit(eventId)
      if (options.intervalMs > 0) await delay(options.intervalMs)
    }

    const expectedDeliveries = options.messages * (clientCount - 1)
    await waitFor(
      () => latencies.length >= expectedDeliveries,
      options.timeoutMs,
      `${expectedDeliveries} message deliveries`,
    ).catch(() => undefined)

    if (options.demoSeconds > 0) {
      const visibleBots = clients.filter((client) => client.demoFile).length
      console.log(
        `  Demo active in room ${room}: ${visibleBots}/${clientCount} bots found a visible file.`,
      )
      const steps = options.demoSeconds * 2
      for (let step = 0; step < steps; step += 1) {
        for (const client of clients) client.moveDemoCursor(step)
        if (step % 4 === 0) {
          for (const client of clients) client.appendDemoEdit(step / 4 + 1)
        }
        await delay(500)
      }
    }

    const delivered = latencies.length
    const errors = clients.flatMap((client) => client.errors)
    return {
      clients: clientCount,
      connectionMs: Math.round(connectionMs),
      delivered,
      deliveryRate: delivered / expectedDeliveries,
      errors: errors.length,
      expectedDeliveries,
      p50Ms: Math.round(percentile(latencies, 50) ?? 0),
      p95Ms: Math.round(percentile(latencies, 95) ?? 0),
      p99Ms: Math.round(percentile(latencies, 99) ?? 0),
      room,
    }
  } finally {
    for (const client of clients) client.close()
    await delay(100)
  }
}

function printResult(result) {
  console.log(
    [
      String(result.clients).padStart(4),
      `${(result.deliveryRate * 100).toFixed(2)}% delivery`.padStart(16),
      `p50 ${result.p50Ms} ms`.padStart(12),
      `p95 ${result.p95Ms} ms`.padStart(12),
      `p99 ${result.p99Ms} ms`.padStart(12),
      `${result.errors} errors`.padStart(10),
      `connected in ${result.connectionMs} ms`,
    ].join(' | '),
  )
}

async function main() {
  const options = parseArguments(process.argv.slice(2))
  if (options.demoSeconds > 0 && (!options.room || options.clients.length !== 1)) {
    throw new Error(
      'Visible demo mode requires --room and exactly one value in --clients',
    )
  }

  console.log(`Endpoint: ${options.url}`)
  console.log(`Room sizes: ${options.clients.join(', ')}`)
  if (options.demoSeconds > 0) {
    console.log(`Open the live room now: ${visibleRoomUrl(options)}`)
  }

  const results = []
  for (const clientCount of options.clients) {
    const room = options.room || `load-test-${clientCount}-${randomUUID()}`
    process.stdout.write(`Testing ${clientCount} clients...\n`)
    const result = await runRoom(options, clientCount, room)
    results.push(result)
    printResult(result)

    if (result.deliveryRate < 0.99 || result.errors > 0) {
      console.log('Stopping ramp because reliability fell below 99%.')
      break
    }
  }

  console.log('\nJSON results')
  console.log(JSON.stringify(results, null, 2))
  if (results.some((result) => result.deliveryRate < 0.99 || result.errors > 0)) {
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
