import { randomUUID } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'

const SHELLS = new Set(['bash', 'zsh', 'powershell', 'cmd'])
const MAX_SESSIONS = 4
const MAX_COLS = 400
const MAX_ROWS = 200

export function validateStartRequest(message) {
  if (!message || typeof message !== 'object' || message.type !== 'start' || message.protocol !== 'Local Shell') {
    throw new Error('Only Local Shell profiles are supported by this daemon.')
  }
  if (!SHELLS.has(message.command)) throw new Error('Unsupported shell command.')

  const cols = Number.isInteger(message.cols) ? Math.min(MAX_COLS, Math.max(2, message.cols)) : 80
  const rows = Number.isInteger(message.rows) ? Math.min(MAX_ROWS, Math.max(2, message.rows)) : 24
  if (typeof message.cwd !== 'string' || message.cwd.trim().length === 0 || message.cwd.length > 2048) {
    throw new Error('A valid working directory is required.')
  }

  const cwd = resolve(message.cwd)
  if (!isAbsolute(cwd) || !existsSync(cwd) || !statSync(cwd).isDirectory()) {
    throw new Error('Working directory does not exist or is not a directory.')
  }
  return { command: message.command, cwd, cols, rows }
}

function executableFor(command, platform) {
  if (platform === 'win32') {
    return {
      bash: 'bash.exe',
      zsh: 'zsh.exe',
      powershell: 'powershell.exe',
      cmd: 'cmd.exe',
    }[command]
  }
  return {
    bash: 'bash',
    zsh: 'zsh',
    powershell: 'pwsh',
    cmd: 'cmd',
  }[command]
}

function shellArgs(command, platform) {
  if (command === 'powershell') return platform === 'win32' ? ['-NoLogo'] : ['-NoLogo']
  if (command === 'cmd' && platform === 'win32') return ['/Q']
  return []
}

function terminalEnvironment(source, platform) {
  const allowed = platform === 'win32'
    ? ['PATH', 'SystemRoot', 'WINDIR', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'TEMP', 'TMP', 'ComSpec', 'APPDATA', 'LOCALAPPDATA']
    : ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM', 'TMPDIR']
  const env = Object.fromEntries(allowed.flatMap((key) => source[key] === undefined ? [] : [[key, source[key]]]))
  if (!env.PATH) env.PATH = platform === 'win32' ? 'C:\\Windows\\System32' : '/usr/bin:/bin'
  env.TERM = 'xterm-256color'
  return env
}

export class TerminalManager {
  #sessions = new Map()
  #ptyFactory
  #platform
  #env

  constructor({ ptyFactory, platform = process.platform, env = process.env, maxSessions = MAX_SESSIONS }) {
    if (typeof ptyFactory !== 'function') throw new TypeError('A PTY factory is required.')
    this.#ptyFactory = ptyFactory
    this.#platform = platform
    this.#env = env
    this.maxSessions = maxSessions
  }

  get size() {
    return this.#sessions.size
  }

  start(socket, request) {
    if (this.#sessions.size >= this.maxSessions) throw new Error('Maximum number of local terminal sessions reached.')
    const config = validateStartRequest(request)
    const id = randomUUID()
    const process = this.#ptyFactory(
      executableFor(config.command, this.#platform),
      shellArgs(config.command, this.#platform),
      {
        name: 'xterm-256color',
        cols: config.cols,
        rows: config.rows,
        cwd: config.cwd,
        env: terminalEnvironment(this.#env, this.#platform),
      },
    )
    const session = { id, socket, process, disposed: false }
    this.#sessions.set(id, session)

    session.dataListener = process.onData((data) => {
      if (socket.readyState !== 1) return
      if (socket.bufferedAmount > 1_000_000) {
        this.close(id)
        socket.close(1013, 'Terminal output buffer limit reached.')
        return
      }
      socket.send(JSON.stringify({ type: 'output', data }))
    })
    session.exitListener = process.onExit(({ exitCode, signal }) => {
      this.#send(socket, { type: 'exit', exitCode, signal })
      this.close(id, false)
      socket.close(1000, 'Terminal process exited.')
    })
    return id
  }

  handle(socket, message) {
    const session = [...this.#sessions.values()].find((item) => item.socket === socket)
    if (!session) throw new Error('Terminal session has not started.')
    if (message?.type === 'input' && typeof message.data === 'string' && message.data.length <= 16_384) {
      session.process.write(message.data)
      return
    }
    if (
      message?.type === 'resize' &&
      Number.isInteger(message.cols) &&
      Number.isInteger(message.rows) &&
      message.cols >= 2 && message.cols <= MAX_COLS &&
      message.rows >= 2 && message.rows <= MAX_ROWS
    ) {
      session.process.resize(message.cols, message.rows)
      return
    }
    throw new Error('Unsupported terminal message.')
  }

  closeForSocket(socket) {
    for (const [id, session] of this.#sessions) {
      if (session.socket === socket) this.close(id)
    }
  }

  close(id, terminate = true) {
    const session = this.#sessions.get(id)
    if (!session || session.disposed) return
    session.disposed = true
    this.#sessions.delete(id)
    session.dataListener?.dispose()
    session.exitListener?.dispose()
    if (terminate) session.process.kill()
  }

  closeAll() {
    for (const id of this.#sessions.keys()) this.close(id)
  }

  #send(socket, message) {
    if (socket.readyState === 1) socket.send(JSON.stringify(message))
  }
}

export const terminalLimits = Object.freeze({ maxSessions: MAX_SESSIONS, maxCols: MAX_COLS, maxRows: MAX_ROWS })
