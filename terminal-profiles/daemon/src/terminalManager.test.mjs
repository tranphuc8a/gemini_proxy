import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { TerminalManager, validateStartRequest } from './terminalManager.mjs'

function fakePty() {
  const state = { writes: [], resizes: [], killed: false, data: null, exit: null, disposed: [] }
  const process = {
    write: (data) => state.writes.push(data),
    resize: (cols, rows) => state.resizes.push([cols, rows]),
    kill: () => { state.killed = true },
    onData: (handler) => {
      state.data = handler
      return { dispose: () => state.disposed.push('data') }
    },
    onExit: (handler) => {
      state.exit = handler
      return { dispose: () => state.disposed.push('exit') }
    },
  }
  return { state, process }
}

function socket() {
  return {
    readyState: 1,
    bufferedAmount: 0,
    sent: [],
    send(message) { this.sent.push(JSON.parse(message)) },
    close() { this.readyState = 3 },
  }
}

test('validates Local Shell protocol, allowed shell, and existing working directory', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'terminal-daemon-'))
  try {
    assert.deepEqual(validateStartRequest({
      type: 'start',
      protocol: 'Local Shell',
      command: 'powershell',
      cwd,
      cols: 900,
      rows: 1,
    }), { command: 'powershell', cwd, cols: 400, rows: 2 })
    assert.throws(() => validateStartRequest({ type: 'start', protocol: 'SSH' }), /Only Local Shell/)
    assert.throws(() => validateStartRequest({
      type: 'start',
      protocol: 'Local Shell',
      command: 'node',
      cwd,
    }), /Unsupported shell/)
    assert.throws(() => validateStartRequest({
      type: 'start',
      protocol: 'Local Shell',
      command: 'cmd',
      cwd: join(cwd, 'missing'),
    }), /working directory/i)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('starts a shell with a restricted environment and relays input, resize, output, and cleanup', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'terminal-daemon-'))
  const fake = fakePty()
  let spawnArgs
  const manager = new TerminalManager({
    ptyFactory: (...args) => { spawnArgs = args; return fake.process },
    platform: 'win32',
    env: { PATH: 'safe-path', SystemRoot: 'C:\\Windows', SECRET_KEY: 'must-not-inherit' },
  })
  const client = socket()

  try {
    const id = manager.start(client, {
      type: 'start',
      protocol: 'Local Shell',
      command: 'powershell',
      cwd,
      cols: 100,
      rows: 35,
    })
    assert.ok(id)
    assert.equal(manager.size, 1)
    assert.equal(spawnArgs[0], 'powershell.exe')
    assert.deepEqual(spawnArgs[2], {
      name: 'xterm-256color',
      cols: 100,
      rows: 35,
      cwd,
      env: { PATH: 'safe-path', SystemRoot: 'C:\\Windows', TERM: 'xterm-256color' },
    })

    manager.handle(client, { type: 'input', data: 'echo ready\r' })
    manager.handle(client, { type: 'resize', cols: 120, rows: 40 })
    fake.state.data('ready\r\n')
    assert.deepEqual(fake.state.writes, ['echo ready\r'])
    assert.deepEqual(fake.state.resizes, [[120, 40]])
    assert.deepEqual(client.sent, [{ type: 'output', data: 'ready\r\n' }])

    manager.closeForSocket(client)
    assert.equal(manager.size, 0)
    assert.equal(fake.state.killed, true)
    assert.deepEqual(fake.state.disposed.sort(), ['data', 'exit'])
  } finally {
    manager.closeAll()
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('limits concurrent sessions and rejects oversized input or invalid resize requests', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'terminal-daemon-'))
  const fake = fakePty()
  const manager = new TerminalManager({ ptyFactory: () => fake.process, maxSessions: 1 })
  const client = socket()
  const request = { type: 'start', protocol: 'Local Shell', command: 'bash', cwd }
  try {
    manager.start(client, request)
    assert.throws(() => manager.start(socket(), request), /Maximum number/)
    assert.throws(() => manager.handle(client, { type: 'input', data: 'x'.repeat(16_385) }), /Unsupported terminal message/)
    assert.throws(() => manager.handle(client, { type: 'resize', cols: 1000, rows: 24 }), /Unsupported terminal message/)
  } finally {
    manager.closeAll()
    rmSync(cwd, { recursive: true, force: true })
  }
})
