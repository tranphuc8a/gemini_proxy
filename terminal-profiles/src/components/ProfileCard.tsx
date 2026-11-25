import { useMemo, useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowUpRight,
  Cloud,
  Cpu,
  Database,
  GripVertical,
  MoreHorizontal,
  Monitor,
  Network,
  Server,
  Star,
  Terminal,
} from 'lucide-react'
import type { ProfileIcon, TerminalProfile } from '../types'

interface ProfileCardProps {
  profile: TerminalProfile
  view: 'grid' | 'list'
  onEdit: (profile: TerminalProfile) => void
  onDuplicate: (profile: TerminalProfile) => void
  onDelete: (profile: TerminalProfile) => void
  onToggleFavorite: (profile: TerminalProfile) => void
  onConnect: (profile: TerminalProfile) => void
}

const iconComponents: Record<ProfileIcon, typeof Server> = {
  Server,
  Terminal,
  Database,
  Cloud,
  Cpu,
  Monitor,
  Network,
}

const protocolClass: Record<TerminalProfile['protocol'], string> = {
  SSH: 'protocol-ssh',
  'Local Shell': 'protocol-local',
  Telnet: 'protocol-telnet',
  Serial: 'protocol-serial',
}

const schemeClass: Record<TerminalProfile['colorScheme'], string> = {
  'Catppuccin Mocha': 'color-blue',
  Dracula: 'color-violet',
  Nord: 'color-cyan',
  'Tokyo Night': 'color-pink',
  'Solarized Dark': 'color-orange',
}

function relativeDate(value: string) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86400000))
  if (days === 0) return 'Hôm nay'
  if (days === 1) return 'Hôm qua'
  return `${days} ngày trước`
}

function connectionLabel(profile: TerminalProfile) {
  if (profile.protocol === 'SSH' || profile.protocol === 'Telnet') {
    const { host, port, username } = profile.connectionDetails
    return `${username}@${host}:${port}`
  }
  if (profile.protocol === 'Local Shell') {
    return `${profile.connectionDetails.command} · ${profile.connectionDetails.workingDirectory}`
  }
  return `${profile.connectionDetails.devicePath} · ${profile.connectionDetails.baudRate} baud`
}

export default function ProfileCard({
  profile,
  view,
  onEdit,
  onDuplicate,
  onDelete,
  onToggleFavorite,
  onConnect,
}: ProfileCardProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const sortableData = useMemo(() => ({ group: profile.group }), [profile.group])
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging } = useSortable({
    id: profile.id,
    data: sortableData,
  })
  const Icon = iconComponents[profile.icon]
  const colorClass = schemeClass[profile.colorScheme]

  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.45 : undefined }}
      className={`profile-card ${view === 'list' ? 'profile-card-list' : ''}`}
    >
      <button ref={setActivatorNodeRef} className="drag-handle" aria-label={`Sắp xếp ${profile.name}`} title="Kéo để sắp xếp hoặc chuyển nhóm" {...attributes} {...listeners}>
        <GripVertical size={15} aria-hidden="true" />
      </button>
      <div className={`profile-icon ${colorClass}`}><Icon size={20} strokeWidth={1.8} /></div>
      <div className="profile-main">
        <div className="profile-title-line">
          <h3>{profile.name}</h3>
          <span className={`protocol-badge ${protocolClass[profile.protocol]}`}>{profile.protocol}</span>
          {profile.isFavorite && <Star className="favorite-indicator" size={14} fill="currentColor" />}
        </div>
        <p className="profile-host">{connectionLabel(profile)}</p>
        <div className="profile-meta">
          <span className="group-label"><span className={`group-dot ${colorClass}`} />{profile.group}</span>
          <span className="updated-label">Cập nhật {relativeDate(profile.updatedAt)}</span>
        </div>
        {profile.tags.length > 0 && (
          <div className="profile-tags">{profile.tags.slice(0, 3).map((tag) => <span className="profile-tag" key={tag}>{tag}</span>)}</div>
        )}
      </div>
      <div className="profile-actions">
        <button className="icon-button" aria-label={profile.isFavorite ? `Bỏ ghim ${profile.name}` : `Ghim ${profile.name}`} title={profile.isFavorite ? 'Bỏ ghim' : 'Ghim'} onClick={() => onToggleFavorite(profile)}>
          <Star size={16} fill={profile.isFavorite ? 'currentColor' : 'none'} className={profile.isFavorite ? 'favorite-indicator' : ''} />
        </button>
        <div className="menu-anchor">
          <button className="icon-button" aria-label={`Tùy chọn ${profile.name}`} aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}><MoreHorizontal size={18} /></button>
          {menuOpen && (
            <div className="profile-menu">
              <button onClick={() => { setMenuOpen(false); onEdit(profile) }}>Sửa nhanh</button>
              <button onClick={() => { setMenuOpen(false); onDuplicate(profile) }}>Nhân bản</button>
              <button className="menu-danger" onClick={() => { setMenuOpen(false); onDelete(profile) }}>Xóa hồ sơ</button>
            </div>
          )}
        </div>
        <button className="open-profile" onClick={() => onConnect(profile)} title={`Mô phỏng kết nối ${profile.name}`}>
          <span>Connect</span><ArrowUpRight size={15} />
        </button>
      </div>
    </article>
  )
}
