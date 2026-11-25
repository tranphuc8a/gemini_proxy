import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { WebSocket, WebSocketServer } from 'ws'
import pty from 'node-pty'
import { TerminalManager } from './terminalManager.mjs'

const HOST = '127.0.0.1'
const PORT = Number(process.env.TERMINAL_DAEMON_PORT ?? 46820)
const AUTH_TIMEOUT_MS = 5_000
const MAX_CONNECTIONS = 8
const TOKEN = randomBytes(32).toString('hex')

function allowedOrigins() {
  const configured = process.env.TERMINAL_DAEMON_ORIGINS
  if (!configured) {
    throw new Error('Set TERMINAL_DAEMON_ORIGINS to the exact web app origin before starting the daemon.')
  }
  const origins = configured.split(',').map((value) => value.trim()).filter(Boolean)
  if (!origins.length || origins.includes('*')) throw new Error('Wildcard or empty allowed origins are not permitted.')
  for (const origin of origins) {
    const parsed = new URL(origin)
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin) {
      throw new Error(`Invalid web app origin: ${origin}`)
    }
  }
  return new Set(origins)
}

function safeSend(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}

const origins = allowedOrigins()
const manager = new TerminalManager({ ptyFactory: (file, args, options) => pty.spawn(file, args, options) })
const httpServer = createServer((request, response) => {
  if (request.method === 'GET' && request.url === '/health') {
    response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    response.end(JSON.stringify({ status: 'ok', sessions: manager.size }))
    return
  }
  response.writeHead(404, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  response.end(JSON.stringify({ error: 'Not found' }))
})

const websocketServer = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })

httpServer.on('upgrade', (request, socket, head) => {
  if (request.url !== '/terminal' || !origins.has(request.headers.origin)) {
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    socket.destroy()
    return
  }
  if (websocketServer.clients.size >= MAX_CONNECTIONS) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n')
    socket.destroy()
    return
  }
  websocketServer.handleUpgrade(request, socket, head, (websocket) => {
    websocketServer.emit('connection', websocket, request)
  })
})

websocketServer.on('connection', (socket) => {
  let authenticated = false
  let started = false
  const timeout = setTimeout(() => socket.close(1008, 'Authentication timed out.'), AUTH_TIMEOUT_MS)

  socket.on('message', (raw, isBinary) => {
    if (isBinary) {
      socket.close(1003, 'Text frames only.')
      return
    }
    let message
    try {
      message = JSON.parse(raw.toString())
    } catch {
      safeSend(socket, { type: 'error', message: 'Invalid JSON message.' })
      socket.close(1007, 'Invalid JSON message.')
      return
    }

    if (!authenticated) {
      const supplied = typeof message?.token === 'string' ? Buffer.from(message.token) : Buffer.alloc(0)
      const expected = Buffer.from(TOKEN)
      const matches = supplied.length === expected.length && timingSafeEqual(supplied, expected)
      if (message?.type !== 'authenticate' || !matches) {
        socket.close(1008, 'Authentication failed.')
        return
      }
      authenticated = true
      clearTimeout(timeout)
      safeSend(socket, { type: 'authenticated' })
      return
    }

    try {
      if (!started && message?.type === 'start') {
        const sessionId = manager.start(socket, message)
        started = true
        safeSend(socket, { type: 'started', sessionId })
        return
      }
      if (started) {
        manager.handle(socket, message)
        return
      }
      throw new Error('Start a Local Shell session after authentication.')
    } catch (error) {
      safeSend(socket, {
        type: 'error',
        message: error instanceof Error ? error.message : 'Could not start terminal session.',
      })
      socket.close(1008, 'Invalid terminal request.')
    }
  })

  socket.on('close', () => {
    clearTimeout(timeout)
    manager.closeForSocket(socket)
  })
  socket.on('error', () => manager.closeForSocket(socket))
})

httpServer.listen(PORT, HOST, () => {
  console.log(`Local terminal daemon listening on ${HOST}:${PORT}`)
  console.log(`Allowed web app origin(s): ${[...origins].join(', ')}`)
  console.log(`Pairing token (keep private; not saved): ${TOKEN}`)
  console.log('Only Local Shell profiles are accepted. Ctrl+C stops the daemon and closes all sessions.')
})

function stop() {
  manager.closeAll()
  websocketServer.close()
  httpServer.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 2_000).unref()
}

process.once('SIGINT', stop)
process.once('SIGTERM', stop)
