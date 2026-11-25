import { Plus, Terminal, X } from 'lucide-react'
import type { TerminalSession } from '../types'
import TerminalPanel from './TerminalPanel'

interface ConnectionDialogProps {
  sessions: TerminalSession[]
  activeSessionId: string
  onSelect: (id: string) => void
  onCloseSession: (id: string) => void
  onCloseWorkspace: () => void
  onCreateProfile: () => void
  daemonUrl: string
  pairingToken: string
  onStatusChange: (id: string, status: TerminalSession['status'], detail?: string) => void
  onConfigureDaemon: () => void
}

export default function ConnectionDialog({
  sessions,
  activeSessionId,
  onSelect,
  onCloseSession,
  onCloseWorkspace,
  onCreateProfile,
  daemonUrl,
  pairingToken,
  onStatusChange,
  onConfigureDaemon,
}: ConnectionDialogProps) {
  const activeSession = sessions.find((session) => session.id === activeSessionId) ?? sessions[0]
  if (!activeSession) return null
  const { profile } = activeSession

  return (
    <div className="modal-backdrop terminal-workspace-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onCloseWorkspace()}>
      <section className="dialog terminal-workspace-dialog" role="dialog" aria-modal="true" aria-labelledby="connection-dialog-title">
        <div className="dialog-heading">
          <div className="connection-title">
            <div className="connection-title-icon"><Terminal size={17} /></div>
            <div><span className="eyebrow">WORKSPACE TERMINAL · {sessions.length} PHIÊN</span><h2 id="connection-dialog-title">{profile.name}</h2></div>
          </div>
          <div className="terminal-workspace-actions">
            <button type="button" className="button button-quiet button-small" onClick={onCreateProfile}><Plus size={14} />Thêm hồ sơ</button>
            <button type="button" className="icon-button" aria-label="Đóng workspace terminal" onClick={onCloseWorkspace}><X size={18} /></button>
          </div>
        </div>
        <div className="terminal-session-tabs" role="tablist" aria-label="Các phiên terminal">
          {sessions.map((session) => (
            <div className={`terminal-session-tab ${session.id === activeSession.id ? 'active' : ''}`} key={session.id}>
              <button
                type="button"
                role="tab"
                aria-selected={session.id === activeSession.id}
                aria-label={`Chọn phiên ${session.profile.name}`}
                onClick={() => onSelect(session.id)}
              >
                <Terminal size={13} /><span>{session.profile.name}</span><small className={`session-status status-${session.status}`}>{session.status}</small>
              </button>
              <button
                type="button"
                className="terminal-session-close"
                aria-label={`Đóng phiên ${session.profile.name}`}
                onClick={() => onCloseSession(session.id)}
              ><X size={13} /></button>
            </div>
          ))}
        </div>
        <div className="terminal-session-panels">
          {sessions.map((session) => (
            <div className="terminal-session-panel" key={session.id} hidden={session.id !== activeSession.id}>
              <TerminalPanel
                session={session}
                active={session.id === activeSession.id}
                daemonUrl={daemonUrl}
                pairingToken={pairingToken}
                onStatusChange={onStatusChange}
                onConfigure={onConfigureDaemon}
              />
            </div>
          ))}
        </div>
        <div className="dialog-actions"><button type="button" className="button button-primary" onClick={() => onCloseSession(activeSession.id)}>Đóng phiên</button></div>
      </section>
    </div>
  )
}
