import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Command, Layers2, Search, Server, Settings2, Shield, Terminal, X } from 'lucide-react'
import type { Section, TerminalProfile } from '../types'

interface CommandPaletteProps {
  profiles: TerminalProfile[]
  onClose: () => void
  onNavigate: (section: Section) => void
  onSelectProfile: (profile: TerminalProfile) => void
}

const sections: { id: Section; label: string; Icon: typeof Terminal }[] = [
  { id: 'profiles', label: 'Đi tới Hồ sơ', Icon: Terminal },
  { id: 'groups', label: 'Đi tới Nhóm', Icon: Layers2 },
  { id: 'vault', label: 'Mở Kho bí mật', Icon: Shield },
  { id: 'settings', label: 'Mở Cài đặt', Icon: Settings2 },
]

export default function CommandPalette({ profiles, onClose, onNavigate, onSelectProfile }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [onClose])

  const matches = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    return profiles.filter((profile) => {
      const location = profile.protocol === 'SSH' || profile.protocol === 'Telnet'
        ? profile.connectionDetails.host
        : profile.protocol === 'Local Shell'
          ? profile.connectionDetails.workingDirectory
          : profile.connectionDetails.devicePath
      return !term || `${profile.name} ${location} ${profile.group} ${profile.tags.join(' ')}`.toLocaleLowerCase().includes(term)
    }).slice(0, 5)
  }, [profiles, query])
  const visibleSections = sections.filter((section) => !query || section.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
  const resultCount = visibleSections.length + matches.length

  const activateSelection = (index: number) => {
    if (index < visibleSections.length) {
      onNavigate(visibleSections[index].id)
      onClose()
      return
    }
    const profile = matches[index - visibleSections.length]
    if (profile) {
      onSelectProfile(profile)
      onClose()
    }
  }

  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="command-palette" role="dialog" aria-modal="true" aria-label="Tìm nhanh">
        <div className="palette-search">
          <Search size={18} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setSelectedIndex(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' && resultCount) {
                event.preventDefault()
                setSelectedIndex((index) => (index + 1) % resultCount)
              } else if (event.key === 'ArrowUp' && resultCount) {
                event.preventDefault()
                setSelectedIndex((index) => (index - 1 + resultCount) % resultCount)
              } else if (event.key === 'Enter' && resultCount) {
                event.preventDefault()
                activateSelection(selectedIndex)
              } else if (event.key === 'Escape') {
                onClose()
              }
            }}
            placeholder="Tìm hồ sơ hoặc mở một mục..."
          />
          <button className="palette-close" aria-label="Đóng tìm nhanh" onClick={onClose}><X size={16} /></button>
        </div>
        {visibleSections.length > 0 && (
          <div className="palette-group">
            <span className="palette-caption">ĐIỀU HƯỚNG</span>
            {visibleSections.map(({ id, label, Icon }, index) => (
              <button className={`palette-result ${selectedIndex === index ? 'palette-result-selected' : ''}`} key={id} onMouseEnter={() => setSelectedIndex(index)} onClick={() => activateSelection(index)}>
                <span className="palette-result-icon"><Icon size={16} /></span><span>{label}</span><ArrowRight size={14} className="result-arrow" />
              </button>
            ))}
          </div>
        )}
        {matches.length > 0 && (
          <div className="palette-group">
            <span className="palette-caption">HỒ SƠ</span>
            {matches.map((profile, index) => {
              const resultIndex = visibleSections.length + index
              return <button className={`palette-result ${selectedIndex === resultIndex ? 'palette-result-selected' : ''}`} key={profile.id} onMouseEnter={() => setSelectedIndex(resultIndex)} onClick={() => activateSelection(resultIndex)}>
                <span className={`palette-result-icon color-blue`}><Server size={15} /></span>
                <span className="palette-profile-name">{profile.name}<small>{profile.protocol === 'SSH' || profile.protocol === 'Telnet' ? profile.connectionDetails.host : profile.protocol === 'Local Shell' ? profile.connectionDetails.workingDirectory : profile.connectionDetails.devicePath}</small></span>
                <Command size={13} className="result-arrow" />
              </button>
            })}
          </div>
        )}
        {visibleSections.length === 0 && matches.length === 0 && <p className="palette-empty">Không tìm thấy kết quả phù hợp.</p>}
        <div className="palette-footer"><span><kbd>↑</kbd><kbd>↓</kbd> để duyệt</span><span><kbd>Esc</kbd> đóng</span></div>
      </section>
    </div>
  )
}
