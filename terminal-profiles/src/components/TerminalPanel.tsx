import { useEffect, useRef } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { Terminal } from '@xterm/xterm'
import type { TerminalSession } from '../types'
import { isPairingToken, parseLoopbackWebSocketUrl } from '../lib/localDaemon'

interface TerminalPanelProps {
  session: TerminalSession
  active: boolean
  daemonUrl: string
  pairingToken: string
  onStatusChange: (id: string, status: TerminalSession['status'], detail?: string) => void
  onConfigure: () => void
}

function isLocalShell(session: TerminalSession): session is TerminalSession & {
  profile: Extract<TerminalSession['profile'], { protocol: 'Local Shell' }>
} {
  return session.profile.protocol === 'Local Shell'
}

export default function TerminalPanel({
  session,
  active,
  daemonUrl,
  pairingToken,
  onStatusChange,
  onConfigure,
}: TerminalPanelProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const sessionId = session.id
  const profile = session.profile

  useEffect(() => {
    if (profile.protocol !== 'Local Shell' || !hostRef.current) return
    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
      fontSize: 13,
      scrollback: 5_000,
      theme: {
        background: '#1e1e2e',
        foreground: '#cdd6f4',
        cursor: '#f5e0dc',
        selectionBackground: '#45475a',
        black: '#45475a',
        red: '#f38ba8',
        green: '#a6e3a1',
        yellow: '#f9e2af',
        blue: '#89b4fa',
        magenta: '#cba6f7',
        cyan: '#94e2d5',
        white: '#bac2de',
        brightBlack: '#585b70',
        brightRed: '#f38ba8',
        brightGreen: '#a6e3a1',
        brightYellow: '#f9e2af',
        brightBlue: '#89b4fa',
        brightMagenta: '#cba6f7',
        brightCyan: '#94e2d5',
        brightWhite: '#a6adc8',
      },
    })
    const fitAddon = new FitAddon()
    terminal.loadAddon(fitAddon)
    terminal.loadAddon(new WebLinksAddon())
    terminal.open(hostRef.current)
    terminalRef.current = terminal
    fitRef.current = fitAddon

    const endpoint = parseLoopbackWebSocketUrl(daemonUrl)
    if (!endpoint || !isPairingToken(pairingToken)) {
      const message = 'Configure a loopback daemon URL and its 64-character pairing token in Settings.'
      terminal.writeln(`\r\n\u001b[33m${message}\u001b[0m`)
      onStatusChange(sessionId, 'error', 'Local daemon settings are missing or invalid.')
      return () => {
        terminal.dispose()
        terminalRef.current = null
        fitRef.current = null
      }
    }

    let disposed = false
    let authenticated = false
    let started = false
    let failed = false
    const socket = new WebSocket(endpoint)
    const reportError = (message: string) => {
      failed = true
      onStatusChange(sessionId, 'error', message)
      terminal.writeln(`\r\n\u001b[31m${message}\u001b[0m`)
    }

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'authenticate', token: pairingToken.trim() }))
    }
    socket.onmessage = (event) => {
      let message: { type?: string; data?: string; message?: string }
      try {
        message = JSON.parse(String(event.data)) as typeof message
      } catch {
        reportError('Local daemon returned an invalid message.')
        socket.close()
        return
      }
      if (message.type === 'authenticated') {
        authenticated = true
        const { command, workingDirectory } = profile.connectionDetails
        socket.send(JSON.stringify({
          type: 'start',
          protocol: 'Local Shell',
          command,
          cwd: workingDirectory,
          cols: terminal.cols,
          rows: terminal.rows,
        }))
      } else if (message.type === 'started') {
        started = true
        onStatusChange(sessionId, 'connected')
        terminal.focus()
      } else if (message.type === 'output' && typeof message.data === 'string') {
        terminal.write(message.data)
      } else if (message.type === 'error') {
        reportError(message.message || 'Local daemon rejected the terminal request.')
        socket.close()
      } else if (message.type === 'exit') {
        onStatusChange(sessionId, 'disconnected', 'Shell process exited.')
      }
    }
    socket.onerror = () => {
      if (!disposed) reportError('Cannot reach local daemon. Check that it is running and allows this app origin.')
    }
    socket.onclose = (event) => {
      if (!disposed && !failed) {
        onStatusChange(
          sessionId,
          'disconnected',
          event.reason || (authenticated ? 'Local terminal connection closed.' : 'Pairing was rejected or the daemon is unavailable.'),
        )
      }
    }

    const sendResize = () => {
      if (started && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'resize', cols: terminal.cols, rows: terminal.rows }))
      }
    }
    const resizeSubscription = terminal.onResize(sendResize)
    const inputSubscription = terminal.onData((data) => {
      if (started && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'input', data }))
    })
    const observer = new ResizeObserver(() => {
      if (hostRef.current?.clientWidth && hostRef.current.clientHeight) {
        fitAddon.fit()
        sendResize()
      }
    })
    if (hostRef.current) observer.observe(hostRef.current)

    onStatusChange(sessionId, 'connecting')
    return () => {
      disposed = true
      observer.disconnect()
      resizeSubscription.dispose()
      inputSubscription.dispose()
      socket.onclose = null
      socket.onerror = null
      if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) socket.close()
      terminal.dispose()
      terminalRef.current = null
      fitRef.current = null
    }
  }, [daemonUrl, onStatusChange, pairingToken, profile, sessionId])

  useEffect(() => {
    if (!active || !hostRef.current || !terminalRef.current || !fitRef.current) return
    const frame = requestAnimationFrame(() => {
      if (hostRef.current?.clientWidth && hostRef.current.clientHeight) fitRef.current?.fit()
      terminalRef.current?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [active])

  if (!isLocalShell(session)) {
    return (
      <div className="terminal-unavailable">
        <h3>{session.profile.protocol} terminal chưa được hỗ trợ</h3>
        <p>Daemon này chỉ cho phép Local Shell. Không gửi host hoặc thông tin xác thực mạng tới dịch vụ cục bộ.</p>
        <span role="status">Unsupported protocol</span>
      </div>
    )
  }

  const urlValid = Boolean(parseLoopbackWebSocketUrl(daemonUrl))
  const tokenValid = isPairingToken(pairingToken)
  return (
    <div className="terminal-local-panel">
      <div ref={hostRef} className="xterm-host" aria-label={`Terminal ${session.profile.name}`} />
      {(!urlValid || !tokenValid) && (
        <div className="terminal-config-notice">
          <span>Local daemon chưa được cấu hình. Nhập loopback URL và pairing token ở Settings.</span>
          <button type="button" className="button button-quiet button-small" onClick={onConfigure}>Mở Settings</button>
        </div>
      )}
      {session.status === 'error' && session.statusDetail && <p className="terminal-error" role="alert">{session.statusDetail}</p>}
    </div>
  )
}
