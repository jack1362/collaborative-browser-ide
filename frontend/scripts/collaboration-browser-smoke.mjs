import { setTimeout as delay } from 'node:timers/promises'

const room = process.argv[2]
const holdSeconds = Number(process.argv[3] ?? 120)
const debuggerUrl = process.argv[4] ?? 'http://127.0.0.1:9222'

if (!room) throw new Error('Usage: node collaboration-browser-smoke.mjs <room> [hold-seconds]')

const targets = await fetch(`${debuggerUrl}/json/list`).then((response) => response.json())
const target = targets.find((candidate) => candidate.type === 'page')
if (!target) throw new Error('No headless Edge page target was found')

const socket = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true })
  socket.addEventListener('error', reject, { once: true })
})

let messageId = 0
const pending = new Map()
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  if (!message.id) return
  const request = pending.get(message.id)
  if (!request) return
  pending.delete(message.id)
  if (message.error) request.reject(new Error(message.error.message))
  else request.resolve(message.result)
})

function command(method, params = {}) {
  const id = ++messageId
  socket.send(JSON.stringify({ id, method, params }))
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
}

async function evaluate(expression) {
  const result = await command('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'Browser evaluation failed')
  }
  return result.result.value
}

async function waitFor(expression, description, timeoutMs = 20_000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    if (await evaluate(expression)) return
    await delay(100)
  }
  throw new Error(`Timed out waiting for ${description}`)
}

await command('Page.enable')
await command('Runtime.enable')
await command('Page.navigate', {
  url: `http://127.0.0.1:5173/?project=${encodeURIComponent(room)}&invite=1`,
})
await waitFor(
  'Boolean(document.querySelector("input") || document.querySelector(".monaco-editor"))',
  'the display-name form or Monaco',
)

if (await evaluate('Boolean(document.querySelector("input"))')) {
  await evaluate(`(() => {
    const input = document.querySelector('input')
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, 'Browser Check')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
    document.querySelector('form').requestSubmit()
    return true
  })()`)
}

await waitFor(
  'Boolean(document.querySelector(".monaco-editor .view-lines"))',
  'Monaco to mount',
  30_000,
)
console.log('Real browser and Monaco are connected to the room.')

await delay(holdSeconds * 1_000)
const visibleText = await evaluate(
  `Array.from(document.querySelectorAll('.monaco-editor .view-line'))
    .map((line) => ({ top: Number.parseFloat(line.style.top), text: line.innerText }))
    .sort((left, right) => left.top - right.top)
    .map((line) => line.text)
    .join('\\n')`,
)
console.log(`Browser-visible editor snapshot:\n${visibleText}`)
socket.close()
