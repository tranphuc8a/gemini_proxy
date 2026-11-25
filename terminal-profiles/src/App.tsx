import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check, ChevronDown, Command, Download, Grid2X2, LayoutList, Plus, Search, Server, Shield, ShieldCheck, SlidersHorizontal, Sparkles, Star, Terminal, Upload, X, Layers2,
} from 'lucide-react'
import type { DragEndEvent } from '@dnd-kit/core'
import ProfileGroups from './components/ProfileGroups'
import CommandPalette from './components/CommandPalette'
import ConnectionDialog from './components/ConnectionDialog'
import ProfileDialog from './components/ProfileDialog'
import Sidebar from './components/Sidebar'
import { decodeProfileImport, downloadJson, encodeProfileExport, parseSshConfig } from './lib/dataTransfer'
import { COLLAPSED_GROUPS_KEY, createProfileId, filterProfiles, formValuesFromProfile, loadProfiles, loadRecentConnections, loadStringList, moveProfile, ORDER_KEY, profileFromDraft, saveLocalList, saveProfiles, saveRecentConnections, starterProfiles } from './lib/profiles'
import type { ProfileDraft, Section, TerminalProfile, TerminalSession } from './types'
import { protocols } from './types'

function App() {
  const initial = useMemo(() => loadProfiles(), [])
  const [profiles, setProfiles] = useState(initial.profiles)
  const [shouldPersist, setShouldPersist] = useState(initial.shouldPersist)
  const [storageError, setStorageError] = useState(initial.error ?? '')
  const [storageAvailable, setStorageAvailable] = useState(!initial.error)
  const [section, setSection] = useState<Section>('profiles')
  const [query, setQuery] = useState('')
  const [groupFilter, setGroupFilter] = useState('')
  const [protocolFilter, setProtocolFilter] = useState('')
  const [view, setView] = useState<'grid' | 'list'>('grid')
  const [dialogProfile, setDialogProfile] = useState<TerminalProfile | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [confirmProfile, setConfirmProfile] = useState<TerminalProfile | null>(null)
  const [terminalSessions, setTerminalSessions] = useState<TerminalSession[]>([])
  const [activeTerminalSessionId, setActiveTerminalSessionId] = useState('')
  const [daemonUrl, setDaemonUrl] = useState('')
  const [daemonPairingToken, setDaemonPairingToken] = useState('')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [profileOrder, setProfileOrder] = useState(() => {
    const savedOrder = loadStringList(ORDER_KEY)
    return savedOrder.length ? savedOrder : initial.profiles.map((profile) => profile.id)
  })
  const [collapsedGroups, setCollapsedGroups] = useState(() => loadStringList(COLLAPSED_GROUPS_KEY))
  const [recentConnections, setRecentConnections] = useState(() => loadRecentConnections())
  const [maskExportIdentifiers, setMaskExportIdentifiers] = useState(false)
  const [exportPassphrase, setExportPassphrase] = useState('')
  const [importPassphrase, setImportPassphrase] = useState('')
  const jsonFileInput = useRef<HTMLInputElement>(null)
  const sshFileInput = useRef<HTMLInputElement>(null)

  const groups = useMemo(() => [...new Set(profiles.map((profile) => profile.group).filter(Boolean))].sort(), [profiles])
  const orderedProfiles = useMemo(() => {
    const positions = new Map(profileOrder.map((id, index) => [id, index]))
    return [...profiles].sort((a, b) =>
      (positions.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (positions.get(b.id) ?? Number.MAX_SAFE_INTEGER)
      || a.name.localeCompare(b.name),
    )
  }, [profiles, profileOrder])
  const visibleProfiles = useMemo(
    () => filterProfiles(orderedProfiles, query, groupFilter, protocolFilter),
    [orderedProfiles, query, groupFilter, protocolFilter],
  )

  useEffect(() => {
    if (!shouldPersist) return
    try {
      saveProfiles(profiles)
      saveLocalList(ORDER_KEY, profileOrder.filter((id) => profiles.some((profile) => profile.id === id)))
      setStorageError('')
      setStorageAvailable(true)
    } catch {
      setStorageError('Không thể lưu thay đổi. Hãy kiểm tra dung lượng hoặc quyền lưu trữ của trình duyệt.')
      setStorageAvailable(false)
    }
  }, [profiles, profileOrder, shouldPersist])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3500)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(true)
      }
      if (event.key === 'Escape') {
        setDialogOpen(false)
        setPaletteOpen(false)
        setConfirmProfile(null)
        setTerminalSessions([])
        setActiveTerminalSessionId('')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const saveProfile = (draft: ProfileDraft) => {
    const now = new Date().toISOString()
    if (dialogProfile) {
      const updatedProfile = profileFromDraft(draft, dialogProfile.id, now)
      setProfiles((current) => current.map((profile) => profile.id === dialogProfile.id ? updatedProfile : profile))
      setToast('Đã cập nhật hồ sơ.')
    } else {
      setProfiles((current) => [profileFromDraft(draft, createProfileId(), now), ...current])
      setToast('Hồ sơ mới đã được tạo.')
    }
    setShouldPersist(true)
    setDialogOpen(false)
    setDialogProfile(null)
  }

  const editProfile = (profile: TerminalProfile) => {
    setDialogProfile(profile)
    setDialogOpen(true)
  }

  const openNewProfile = () => {
    setDialogProfile(null)
    setDialogOpen(true)
  }

  const deleteProfile = (profile: TerminalProfile) => {
    setConfirmProfile(profile)
  }

  const confirmDeleteProfile = () => {
    if (!confirmProfile) return
    const profile = confirmProfile
    setProfiles((current) => current.filter((item) => item.id !== profile.id))
    setProfileOrder((current) => current.filter((id) => id !== profile.id))
    const nextRecent = recentConnections.filter((item) => item.id !== profile.id)
    setRecentConnections(nextRecent)
    try {
      saveRecentConnections(nextRecent)
    } catch {
      setStorageError('Không thể cập nhật lịch sử kết nối trên thiết bị.')
    }
    setShouldPersist(true)
    setConfirmProfile(null)
    setToast('Đã xóa hồ sơ.')
  }

  const toggleFavorite = (profile: TerminalProfile) => {
    setProfiles((current) => current.map((item) => item.id === profile.id ? { ...item, isFavorite: !item.isFavorite } : item))
    setShouldPersist(true)
  }

  const handleOpen = (profile: TerminalProfile) => {
    const id = createProfileId()
    setTerminalSessions((current) => [...current, {
      id,
      profile,
      status: profile.protocol === 'Local Shell' ? 'connecting' : 'unsupported',
      ...(profile.protocol === 'Local Shell' ? {} : { statusDetail: 'Only Local Shell is supported by the local daemon.' }),
    }])
    setActiveTerminalSessionId(id)
    const next = [{ id: profile.id, connectedAt: new Date().toISOString() }, ...recentConnections.filter((item) => item.id !== profile.id)].slice(0, 20)
    setRecentConnections(next)
    try {
      saveRecentConnections(next)
    } catch {
      setStorageError('Không thể lưu lịch sử kết nối. Hãy kiểm tra quyền lưu trữ của trình duyệt.')
    }
  }

  const updateTerminalStatus = useCallback((id: string, status: TerminalSession['status'], statusDetail?: string) => {
    setTerminalSessions((current) => current.map((session) =>
      session.id === id ? { ...session, status, statusDetail } : session,
    ))
  }, [])

  const closeTerminalSession = (id: string) => {
    const next = terminalSessions.filter((session) => session.id !== id)
    setTerminalSessions(next)
    if (activeTerminalSessionId === id) setActiveTerminalSessionId(next[next.length - 1]?.id ?? '')
  }

  const configureLocalDaemon = () => {
    setTerminalSessions([])
    setActiveTerminalSessionId('')
    setSection('settings')
  }

  const duplicateProfile = (profile: TerminalProfile) => {
    const copyDraft = formValuesFromProfile(profile)
    copyDraft.name = `${profile.name.slice(0, 72)} (copy)`
    copyDraft.isFavorite = false
    const copy = profileFromDraft(copyDraft, createProfileId(), new Date().toISOString())
    setProfiles((current) => [copy, ...current])
    setShouldPersist(true)
    setToast(`Đã nhân bản "${profile.name}".`)
  }

  const openProfileFromPalette = (profile: TerminalProfile) => {
    setSection('profiles')
    setGroupFilter('')
    setProtocolFilter('')
    setQuery('')
    handleOpen(profile)
  }

  const toggleGroup = (group: string) => {
    const next = collapsedGroups.includes(group)
      ? collapsedGroups.filter((value) => value !== group)
      : [...collapsedGroups, group]
    setCollapsedGroups(next)
    try {
      saveLocalList(COLLAPSED_GROUPS_KEY, next)
    } catch {
      setStorageError('Không thể lưu trạng thái nhóm. Hãy kiểm tra quyền lưu trữ của trình duyệt.')
    }
  }

  const reorderProfiles = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over) return
    const overId = String(over.id)
    const targetGroup = typeof over.data.current?.group === 'string'
      ? over.data.current.group
      : overId.startsWith('group:') ? overId.slice('group:'.length) : ''
    const targetProfile = profiles.find((profile) => profile.id === overId)
    const moved = moveProfile(
      profiles,
      profileOrder,
      String(active.id),
      targetGroup || targetProfile?.group || '',
      targetProfile?.id,
    )
    if (moved.profiles === profiles && moved.order === profileOrder) return
    setProfiles(moved.profiles)
    setShouldPersist(true)
    setProfileOrder(moved.order)
  }

  const exportProfiles = async () => {
    try {
      const content = await encodeProfileExport(profiles, {
        maskIdentifiers: maskExportIdentifiers,
        ...(exportPassphrase ? { passphrase: exportPassphrase } : {}),
      })
      downloadJson('terminal-profiles.json', content)
      setToast(exportPassphrase ? 'Đã xuất cấu hình JSON được mã hóa.' : 'Đã xuất cấu hình JSON.')
      setExportPassphrase('')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Không thể xuất cấu hình.')
    }
  }

  const importFile = async (file: File, format: 'json' | 'ssh') => {
    try {
      const text = await file.text()
      const imported = format === 'json'
        ? await decodeProfileImport(text, importPassphrase)
        : parseSshConfig(text)
      if (!imported.length) throw new Error('Không tìm thấy hồ sơ hợp lệ trong tệp.')
      const withNewIds = imported.map((profile) => ({ ...profile, id: createProfileId() }))
      setProfiles((current) => [...withNewIds, ...current])
      setProfileOrder((current) => [...withNewIds.map((profile) => profile.id), ...current])
      setShouldPersist(true)
      setImportPassphrase('')
      setToast(`Đã nhập ${withNewIds.length} hồ sơ.`)
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Không thể nhập cấu hình.')
    }
  }

  const pinnedProfiles = visibleProfiles.filter((profile) => profile.isFavorite)
  const recentProfiles = recentConnections
    .map((item) => profiles.find((profile) => profile.id === item.id))
    .filter((profile): profile is TerminalProfile => Boolean(profile))
    .slice(0, 5)

  const resetDemo = () => {
    if (!window.confirm('Khôi phục 6 hồ sơ mẫu? Thao tác này sẽ ghi đè danh sách hiện tại.')) return
    setProfiles(starterProfiles)
    setProfileOrder(starterProfiles.map((profile) => profile.id))
    setRecentConnections([])
    try {
      saveRecentConnections([])
    } catch {
      setStorageError('Không thể xóa lịch sử kết nối. Hãy kiểm tra quyền lưu trữ của trình duyệt.')
    }
    setShouldPersist(true)
    setGroupFilter('')
    setProtocolFilter('')
    setQuery('')
    setToast('Đã khôi phục hồ sơ mẫu.')
  }

  const sectionTitle: Record<Section, string> = {
    profiles: 'Hồ sơ terminal',
    groups: 'Nhóm của bạn',
    vault: 'Kho bí mật',
    settings: 'Cài đặt',
  }

  return (
    <div className="app-shell">
      <Sidebar active={section} groupsCount={groups.length} onNavigate={(next) => { setSection(next); setGroupFilter('') }} />
      <main className="main-panel">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-separator">/</span><strong>{sectionTitle[section]}</strong></div>
          <div className="topbar-actions">
            <button className="quick-search" onClick={() => setPaletteOpen(true)} aria-label="Mở tìm nhanh">
              <Search size={16} /><span>Tìm hồ sơ, máy chủ...</span><kbd><Command size={10} /> K</kbd>
            </button>
            <div className="top-avatar" aria-hidden="true">P</div>
          </div>
        </header>

        <div className="content-area">
          {section === 'profiles' && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow-row"><span className="eyebrow">TERMINAL WORKSPACE</span><span className="heading-dot" /> <span className="eyebrow-muted">ĐỒNG BỘ CỤC BỘ</span></div>
                  <h1>Hồ sơ <span>terminal</span></h1>
                  <p className="page-subtitle">Tất cả máy chủ và kết nối của bạn, gọn trong một nơi.</p>
                </div>
                <button className="button button-primary add-profile-button" onClick={openNewProfile}><Plus size={17} />Thêm hồ sơ</button>
              </div>

              <div className="overview-row">
                <div className="overview-card">
                  <div className="overview-icon icon-blue"><Terminal size={17} /></div>
                  <div><span>Tổng hồ sơ</span><strong>{profiles.length.toString().padStart(2, '0')}</strong></div>
                  <span className="overview-note"><span className="tiny-live-dot" />Trên thiết bị này</span>
                </div>
                <div className="overview-card">
                  <div className="overview-icon icon-violet"><SlidersHorizontal size={17} /></div>
                  <div><span>Nhóm</span><strong>{groups.length.toString().padStart(2, '0')}</strong></div>
                  <span className="overview-note">Được sắp xếp</span>
                </div>
                <div className="overview-card">
                  <div className="overview-icon icon-amber"><Star size={17} /></div>
                  <div><span>Đã ghim</span><strong>{profiles.filter((profile) => profile.isFavorite).length.toString().padStart(2, '0')}</strong></div>
                  <span className="overview-note">Truy cập nhanh</span>
                </div>
              </div>

              <div className="section-toolbar">
                <div className="section-heading">
                  <h2>Tất cả hồ sơ <span className="count-pill">{visibleProfiles.length}</span></h2>
                  <p>Quản lý và tổ chức các kết nối của bạn</p>
                </div>
                <div className="view-switch" role="group" aria-label="Kiểu hiển thị">
                  <button className={view === 'grid' ? 'selected' : ''} aria-label="Hiển thị dạng lưới" aria-pressed={view === 'grid'} onClick={() => setView('grid')}><Grid2X2 size={16} /></button>
                  <button className={view === 'list' ? 'selected' : ''} aria-label="Hiển thị dạng danh sách" aria-pressed={view === 'list'} onClick={() => setView('list')}><LayoutList size={17} /></button>
                </div>
              </div>

              <div className="filter-toolbar">
                <label className="inline-search">
                  <Search size={16} />
                  <input aria-label="Tìm hồ sơ" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Lọc theo tên hoặc máy chủ..." />
                  {query && <button aria-label="Xóa tìm kiếm" onClick={() => setQuery('')}><X size={14} /></button>}
                </label>
                <label className="filter-select">
                  <SlidersHorizontal size={15} />
                  <select aria-label="Lọc theo nhóm" value={groupFilter} onChange={(event) => setGroupFilter(event.target.value)}>
                    <option value="">Tất cả nhóm</option>{groups.map((group) => <option key={group}>{group}</option>)}
                  </select><ChevronDown size={14} />
                </label>
                <label className="filter-select">
                  <Terminal size={15} />
                  <select aria-label="Lọc theo giao thức" value={protocolFilter} onChange={(event) => setProtocolFilter(event.target.value)}>
                    <option value="">Tất cả giao thức</option>{protocols.map((protocol) => <option key={protocol}>{protocol}</option>)}
                  </select><ChevronDown size={14} />
                </label>
                {(groupFilter || protocolFilter || query) && <button className="clear-filters" onClick={() => { setGroupFilter(''); setProtocolFilter(''); setQuery('') }}>Xóa lọc</button>}
              </div>

              {pinnedProfiles.length > 0 && (
                <section className="quick-profile-section">
                  <div className="quick-profile-heading"><Star size={15} /><h2>Đã ghim</h2><span>{pinnedProfiles.length}</span></div>
                  <div className="quick-profile-list">
                    {pinnedProfiles.map((profile) => <button key={profile.id} className="quick-profile-chip" onClick={() => handleOpen(profile)}><Star size={13} fill="currentColor" />{profile.name}<span>{profile.group}</span></button>)}
                  </div>
                </section>
              )}
              {recentProfiles.length > 0 && (
                <section className="quick-profile-section recent-section">
                  <div className="quick-profile-heading"><Terminal size={15} /><h2>Gần đây</h2><span>{recentProfiles.length}</span></div>
                  <div className="quick-profile-list">
                    {recentProfiles.map((profile) => <button key={profile.id} className="quick-profile-chip" onClick={() => handleOpen(profile)}>{profile.name}<span>{profile.group}</span></button>)}
                  </div>
                </section>
              )}
              {visibleProfiles.length > 0 ? (
                <ProfileGroups
                  profiles={visibleProfiles}
                  view={view}
                  collapsedGroups={collapsedGroups}
                  onToggleGroup={toggleGroup}
                  onDragEnd={reorderProfiles}
                  onEdit={editProfile}
                  onDuplicate={duplicateProfile}
                  onDelete={deleteProfile}
                  onToggleFavorite={toggleFavorite}
                  onConnect={handleOpen}
                />
              ) : (
                <div className="empty-state">
                  <div className="empty-icon"><Search size={22} /></div><h3>Không tìm thấy hồ sơ</h3>
                  <p>Thử đổi từ khóa hoặc bộ lọc để xem thêm kết quả.</p>
                  <button className="button button-quiet" onClick={() => { setQuery(''); setGroupFilter(''); setProtocolFilter('') }}>Xóa bộ lọc</button>
                </div>
              )}
              <div className="privacy-note"><ShieldCheck size={15} /><span>Hồ sơ được lưu cục bộ trên thiết bị này.</span><button onClick={() => setSection('vault')}>Tìm hiểu về bảo mật <ChevronDown size={13} /></button></div>
            </>
          )}

          {section === 'groups' && (
            <>
              <div className="page-heading">
                <div><div className="eyebrow-row"><span className="eyebrow">TỔ CHỨC</span></div><h1>Nhóm <span>của bạn</span></h1><p className="page-subtitle">Phân loại kết nối theo môi trường và mục đích sử dụng.</p></div>
                <button className="button button-primary" onClick={openNewProfile}><Plus size={17} />Thêm hồ sơ</button>
              </div>
              {groups.length ? (
                <div className="group-grid">
                  {groups.map((group, index) => {
                    const members = profiles.filter((profile) => profile.group === group)
                    return <button className="group-card" key={group} onClick={() => { setGroupFilter(group); setSection('profiles') }}>
                      <div className={`group-large-icon group-icon-${index % 4}`}><Server size={20} /></div>
                      <div className="group-card-main"><h2>{group}</h2><p>{members.length} hồ sơ · {members.map((profile) => profile.protocol).filter((value, i, all) => all.indexOf(value) === i).join(', ')}</p></div>
                      <span className="group-count">{members.length.toString().padStart(2, '0')}</span>
                    </button>
                  })}
                </div>
              ) : <div className="empty-state"><div className="empty-icon"><Layers2 size={22} /></div><h3>Chưa có nhóm nào</h3><p>Tạo hồ sơ đầu tiên để bắt đầu sắp xếp.</p><button className="button button-primary" onClick={openNewProfile}><Plus size={16} />Thêm hồ sơ</button></div>}
            </>
          )}

          {section === 'vault' && (
            <div className="settings-page">
              <div className="page-heading"><div><div className="eyebrow-row"><span className="eyebrow">BẢO MẬT</span></div><h1>Kho <span>bí mật</span></h1><p className="page-subtitle">Thông tin xác thực không nên nằm trong dữ liệu hồ sơ.</p></div></div>
              <div className="vault-hero">
                <div className="vault-illustration"><Shield size={31} /><span><Check size={14} /></span></div>
                <div className="vault-copy"><span className="safe-label"><span />AN TOÀN THEO THIẾT KẾ</span><h2>Không lưu bí mật trong profile</h2><p>Profile chỉ giữ cấu hình kết nối và ID tham chiếu key. Mật khẩu chỉ tồn tại tạm trong form, private key và token không được lưu trong localStorage.</p></div>
              </div>
              <div className="security-callout"><ShieldCheck size={18} /><div><strong>Chỉ lưu ID tham chiếu xác thực</strong><p>localStorage không được mã hóa. Khi tích hợp kết nối thật, hãy resolve keyId qua credential manager của hệ điều hành hoặc một vault chuyên dụng.</p></div></div>
              <div className="vault-placeholder"><div className="vault-placeholder-icon"><Shield size={20} /></div><div><strong>Credential vault chưa tích hợp</strong><span>Password và private key không được ghi trong dữ liệu profile.</span></div><span className="coming-soon">SẮP RA MẮT</span></div>
            </div>
          )}

          {section === 'settings' && (
            <div className="settings-page">
              <div className="page-heading"><div><div className="eyebrow-row"><span className="eyebrow">TÙY CHỈNH</span></div><h1>Cài <span>đặt</span></h1><p className="page-subtitle">Cấu hình workspace và dữ liệu được lưu trên thiết bị.</p></div></div>
              <section className="settings-card"><div className="settings-card-heading"><div><h2>Workspace</h2><p>Thông tin cơ bản về nơi lưu hồ sơ của bạn.</p></div><div className="setting-icon"><Terminal size={18} /></div></div>
                <div className="setting-row"><div><strong>Không gian làm việc</strong><span>Personal workspace</span></div><span className="setting-value">LOCAL</span></div>
                <div className="setting-row"><div><strong>Lưu trữ</strong><span>LocalStorage trên trình duyệt hiện tại</span></div><span className={`setting-value ${storageAvailable ? 'setting-good' : 'setting-error'}`}><span />{storageAvailable ? 'ĐANG BẬT' : 'CẦN KIỂM TRA'}</span></div>
                <div className="setting-row"><div><strong>Phím tắt tìm nhanh</strong><span>Mở command palette từ bất kỳ đâu</span></div><kbd>Ctrl K</kbd></div>
              </section>
              <section className="settings-card">
                <div className="settings-card-heading"><div><h2>Local terminal daemon</h2><p>Ghép cặp với dịch vụ chỉ chạy trên máy này.</p></div><div className="setting-icon"><Terminal size={18} /></div></div>
                <div className="transfer-options">
                  <label className="transfer-field"><span>WebSocket URL (chỉ loopback)</span><input aria-label="Local daemon WebSocket URL" type="text" autoComplete="off" spellCheck={false} value={daemonUrl} onChange={(event) => setDaemonUrl(event.target.value)} placeholder="ws://127.0.0.1:46820/terminal" /></label>
                  <label className="transfer-field"><span>Pairing token (chỉ giữ trong phiên trình duyệt)</span><input aria-label="Local daemon pairing token" type="password" autoComplete="off" spellCheck={false} value={daemonPairingToken} onChange={(event) => setDaemonPairingToken(event.target.value)} placeholder="Dán token một lần từ cửa sổ daemon" /></label>
                  <p className="transfer-note">Daemon chỉ cho phép đúng Origin hiện tại: <code>{window.location.origin}</code>. Không lưu token vào localStorage. Chỉ Local Shell được hỗ trợ; profile SSH/Telnet/Serial không gửi host hoặc thông tin xác thực đến daemon.</p>
                </div>
              </section>
              <section className="settings-card"><div className="settings-card-heading"><div><h2>Dữ liệu hồ sơ</h2><p>Hồ sơ không được đồng bộ lên máy chủ.</p></div><div className="setting-icon setting-icon-amber"><Sparkles size={18} /></div></div>
                <div className="setting-row"><div><strong>{profiles.length} hồ sơ trong workspace</strong><span>Dữ liệu chỉ nằm trên thiết bị này.</span></div><button className="button button-quiet button-small" onClick={resetDemo}>Khôi phục dữ liệu mẫu</button></div>
                <div className="transfer-options">
                  <label className="transfer-check"><input type="checkbox" checked={maskExportIdentifiers} onChange={(event) => setMaskExportIdentifiers(event.target.checked)} /><span>Ẩn host, username, key reference và đường dẫn khi xuất</span></label>
                  <label className="transfer-field"><span>Passphrase mã hóa xuất JSON (tùy chọn)</span><input type="password" autoComplete="new-password" value={exportPassphrase} onChange={(event) => setExportPassphrase(event.target.value)} placeholder="Để trống để xuất JSON thường" /></label>
                  <div className="transfer-actions">
                    <button className="button button-quiet button-small" onClick={() => void exportProfiles()}><Download size={14} />Xuất JSON</button>
                    <button className="button button-quiet button-small" onClick={() => jsonFileInput.current?.click()}><Upload size={14} />Nhập JSON</button>
                    <button className="button button-quiet button-small" onClick={() => sshFileInput.current?.click()}><Upload size={14} />Nhập SSH config</button>
                  </div>
                  <label className="transfer-field"><span>Passphrase để nhập tệp đã mã hóa</span><input type="password" autoComplete="current-password" value={importPassphrase} onChange={(event) => setImportPassphrase(event.target.value)} placeholder="Chỉ cần cho JSON đã mã hóa" /></label>
                  <p className="transfer-note">SSH config được chọn từ tệp trên thiết bị. Chỉ các mục Host cụ thể được nhập; khóa riêng và mật khẩu không được đọc hoặc lưu.</p>
                  <input ref={jsonFileInput} className="visually-hidden" type="file" accept=".json,application/json" aria-label="Chọn tệp JSON hồ sơ" onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void importFile(file, 'json'); event.currentTarget.value = '' }} />
                  <input ref={sshFileInput} className="visually-hidden" type="file" accept=".conf,.config,.txt" aria-label="Chọn tệp SSH config" onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void importFile(file, 'ssh'); event.currentTarget.value = '' }} />
                </div>
                <div className="settings-footnote"><ShieldCheck size={15} />Không có thông tin xác thực nào được lưu trong hồ sơ.</div>
              </section>
            </div>
          )}

          <footer className="page-footer"><span>TERMDESK <i>·</i> TERMINAL PROFILE MANAGER</span><span>CLIENT-SIDE STORAGE <span className="footer-status" /></span></footer>
        </div>
      </main>

      {storageError && <div className="storage-warning" role="status"><ShieldCheck size={16} /><span>{storageError}</span><button aria-label="Đóng thông báo" onClick={() => setStorageError('')}><X size={14} /></button></div>}
      {toast && <div className="toast-message" role="status"><Check size={16} />{toast}</div>}
      {dialogOpen && <ProfileDialog key={dialogProfile?.id ?? 'new'} profile={dialogProfile ?? undefined} groups={groups} onClose={() => setDialogOpen(false)} onSave={saveProfile} />}
      {paletteOpen && <CommandPalette profiles={profiles} onClose={() => setPaletteOpen(false)} onNavigate={setSection} onSelectProfile={openProfileFromPalette} />}
      {confirmProfile && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setConfirmProfile(null)}>
          <section className="dialog confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-dialog-title">
            <div className="dialog-heading">
              <div><span className="eyebrow">XÁC NHẬN</span><h2 id="delete-dialog-title">Xóa hồ sơ này?</h2></div>
              <button type="button" className="icon-button" aria-label="Đóng xác nhận" onClick={() => setConfirmProfile(null)}><X size={18} /></button>
            </div>
            <p className="confirm-copy">Hồ sơ <strong>{confirmProfile.name}</strong> sẽ bị xóa khỏi workspace trên thiết bị này. Thao tác này không thể hoàn tác.</p>
            <div className="dialog-actions">
              <button type="button" className="button button-quiet" onClick={() => setConfirmProfile(null)}>Hủy</button>
              <button type="button" className="button button-danger" onClick={confirmDeleteProfile}>Xóa hồ sơ</button>
            </div>
          </section>
        </div>
      )}
      {terminalSessions.length > 0 && (
        <ConnectionDialog
          sessions={terminalSessions}
          activeSessionId={activeTerminalSessionId}
          onSelect={setActiveTerminalSessionId}
          onCloseSession={closeTerminalSession}
          onCloseWorkspace={() => { setTerminalSessions([]); setActiveTerminalSessionId('') }}
          onCreateProfile={() => { setTerminalSessions([]); setActiveTerminalSessionId(''); openNewProfile() }}
          daemonUrl={daemonUrl}
          pairingToken={daemonPairingToken}
          onStatusChange={updateTerminalStatus}
          onConfigureDaemon={configureLocalDaemon}
        />
      )}
    </div>
  )
}

export default App
