import { Layers2, Server, Settings2, Shield, Terminal } from 'lucide-react'
import type { Section } from '../types'

interface SidebarProps {
  active: Section
  groupsCount: number
  onNavigate: (section: Section) => void
}

const navigation: { id: Section; label: string; Icon: typeof Terminal }[] = [
  { id: 'profiles', label: 'Hồ sơ', Icon: Server },
  { id: 'groups', label: 'Nhóm', Icon: Layers2 },
  { id: 'vault', label: 'Kho bí mật', Icon: Shield },
]

export default function Sidebar({ active, groupsCount, onNavigate }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark"><Terminal size={19} strokeWidth={2.2} /></div>
        <div className="brand-copy"><strong>termdesk</strong><span>PROFILE MANAGER</span></div>
      </div>
      <div className="workspace-picker">
        <div className="workspace-avatar">P</div>
        <div><strong>Personal workspace</strong><span>Local environment</span></div>
        <span className="workspace-chevron">⌄</span>
      </div>
      <div className="side-label">WORKSPACE</div>
      <nav className="sidebar-nav" aria-label="Điều hướng chính">
        {navigation.map(({ id, label, Icon }) => (
          <button key={id} className={`nav-item ${active === id ? 'active' : ''}`} onClick={() => onNavigate(id)} aria-current={active === id ? 'page' : undefined}>
            <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
            {id === 'groups' && <span className="nav-count">{groupsCount}</span>}
          </button>
        ))}
      </nav>
      <div className="side-divider" />
      <button className={`nav-item ${active === 'settings' ? 'active' : ''}`} onClick={() => onNavigate('settings')} aria-current={active === 'settings' ? 'page' : undefined}>
        <Settings2 size={17} strokeWidth={1.8} /><span>Cài đặt</span>
      </button>
      <div className="sidebar-bottom">
        <div className="connection-status"><span className="status-dot" /><span>Chỉ lưu trên thiết bị này</span></div>
        <div className="sidebar-user"><div className="user-avatar">P</div><div><strong>Phúc Trần</strong><span>Local account</span></div><span className="more-dots">···</span></div>
      </div>
    </aside>
  )
}
