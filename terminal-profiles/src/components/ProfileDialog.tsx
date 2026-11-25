import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import {
  Cloud,
  Cpu,
  Database,
  Monitor,
  Network,
  Server,
  Terminal,
  X,
} from 'lucide-react'
import { colorSchemes, profileIcons, protocols, shellCommands, type ProfileDraft, type TerminalProfile } from '../types'
import { formValuesFromProfile } from '../lib/profiles'
import { profileSchema } from '../lib/profileSchema'

type FormTab = 'general' | 'connection' | 'appearance'

interface ProfileDialogProps {
  profile?: TerminalProfile
  groups: string[]
  onClose: () => void
  onSave: (draft: ProfileDraft) => void
}

const iconComponents = {
  Server,
  Terminal,
  Database,
  Cloud,
  Cpu,
  Monitor,
  Network,
}

const tabs: { id: FormTab; label: string }[] = [
  { id: 'general', label: 'Chung' },
  { id: 'connection', label: 'Kết nối' },
  { id: 'appearance', label: 'Giao diện & hành vi' },
]

export default function ProfileDialog({ profile, groups, onClose, onSave }: ProfileDialogProps) {
  const [tab, setTab] = useState<FormTab>('general')
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ProfileDraft>({
    resolver: zodResolver(profileSchema),
    defaultValues: formValuesFromProfile(profile),
  })

  const protocol = watch('protocol')
  const icon = watch('icon')
  const favorite = watch('isFavorite')
  const authType = watch('authType')
  const colorScheme = watch('colorScheme')
  const SelectedIcon = iconComponents[icon]

  useEffect(() => {
    reset(formValuesFromProfile(profile))
    setTab('general')
  }, [profile, reset])

  const submit = (values: ProfileDraft) => {
    onSave(values)
  }

  const handleInvalid = (invalid: Record<string, unknown>) => {
    if ('host' in invalid || 'port' in invalid || 'username' in invalid || 'keyId' in invalid ||
      'workingDirectory' in invalid || 'devicePath' in invalid || 'baudRate' in invalid) {
      setTab('connection')
    } else if ('initialCommand' in invalid) {
      setTab('appearance')
    } else {
      setTab('general')
    }
  }

  const fieldError = (name: keyof ProfileDraft) =>
    errors[name]?.message ? <span className="field-error" role="alert">{errors[name]?.message}</span> : null

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="dialog profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-dialog-title">
        <div className="dialog-heading">
          <div>
            <span className="eyebrow">{profile ? 'CHỈNH SỬA HỒ SƠ' : 'WORKSPACE PROFILE'}</span>
            <h2 id="profile-dialog-title">{profile ? 'Sửa nhanh hồ sơ' : 'Tạo hồ sơ mới'}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Đóng" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="form-tabs" role="tablist" aria-label="Các phần hồ sơ">
          {tabs.map((item) => (
            <button
              type="button"
              role="tab"
              id={`profile-tab-${item.id}`}
              aria-selected={tab === item.id}
              aria-controls={`profile-panel-${item.id}`}
              className={tab === item.id ? 'active' : ''}
              key={item.id}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit(submit, handleInvalid)} noValidate>
          <div className="profile-form-panel" id={`profile-panel-${tab}`} role="tabpanel" aria-labelledby={`profile-tab-${tab}`}>
            {tab === 'general' && (
              <div className="form-grid">
                <label className="field field-wide">
                  <span>Tên hồ sơ <b>*</b></span>
                  <input autoFocus {...register('name')} placeholder="Ví dụ: Production Web Server" aria-invalid={Boolean(errors.name)} />
                  {fieldError('name')}
                </label>
                <label className="field">
                  <span>Giao thức</span>
                  <select {...register('protocol')}>
                    {protocols.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>Nhóm <b>*</b></span>
                  <input list="profile-groups" {...register('group')} placeholder="Ví dụ: AWS" aria-invalid={Boolean(errors.group)} />
                  <datalist id="profile-groups">{groups.map((group) => <option key={group} value={group} />)}</datalist>
                  {fieldError('group')}
                </label>
                <div className="field field-wide">
                  <span>Biểu tượng</span>
                  <div className="icon-options" role="group" aria-label="Biểu tượng hồ sơ">
                    {profileIcons.map((item) => {
                      const Icon = iconComponents[item]
                      return (
                        <button
                          type="button"
                          className={`profile-icon-choice ${icon === item ? 'selected' : ''}`}
                          aria-label={item}
                          aria-pressed={icon === item}
                          key={item}
                          onClick={() => setValue('icon', item, { shouldDirty: true })}
                        >
                          <Icon size={17} />
                        </button>
                      )
                    })}
                    <span className="icon-preview"><SelectedIcon size={17} /> Đang chọn: {icon}</span>
                  </div>
                </div>
                <label className="favorite-toggle">
                  <input type="checkbox" {...register('isFavorite')} />
                  <span className="favorite-toggle-copy"><strong>Ghim hồ sơ này</strong><small>Đưa kết nối lên đầu danh sách.</small></span>
                  <span className={`toggle-track ${favorite ? 'checked' : ''}`} aria-hidden="true"><span /></span>
                </label>
              </div>
            )}

            {tab === 'connection' && (
              <div className="form-grid">
                {(protocol === 'SSH' || protocol === 'Telnet') && (
                  <>
                    <label className="field field-wide">
                      <span>Hostname / địa chỉ IP <b>*</b></span>
                      <input {...register('host')} placeholder="server.example.com" aria-invalid={Boolean(errors.host)} />
                      {fieldError('host')}
                    </label>
                    <label className="field">
                      <span>Cổng <b>*</b></span>
                      <input inputMode="numeric" {...register('port')} placeholder={protocol === 'Telnet' ? '23' : '22'} aria-invalid={Boolean(errors.port)} />
                      {fieldError('port')}
                    </label>
                    <label className="field">
                      <span>Tên người dùng <b>*</b></span>
                      <input autoComplete="username" {...register('username')} placeholder="ubuntu" aria-invalid={Boolean(errors.username)} />
                      {fieldError('username')}
                    </label>
                    <label className="field field-wide">
                      <span>Phương thức xác thực</span>
                      <select {...register('authType')}>
                        <option value="agent">SSH Agent</option>
                        <option value="key">Private key tham chiếu</option>
                        <option value="password">Mật khẩu (không lưu)</option>
                      </select>
                    </label>
                    {authType === 'key' && (
                      <label className="field field-wide">
                        <span>Key ID / tham chiếu <b>*</b></span>
                        <input {...register('keyId')} placeholder="credential-manager:production-key" aria-invalid={Boolean(errors.keyId)} />
                        <small className="field-hint">Chỉ lưu ID tham chiếu; private key không được lưu trong profile.</small>
                        {fieldError('keyId')}
                      </label>
                    )}
                    {authType === 'password' && (
                      <label className="field field-wide">
                        <span>Mật khẩu tạm thời</span>
                        <input type="password" autoComplete="new-password" {...register('password')} placeholder="Chỉ dùng trong phiên form này" />
                        <small className="field-hint">Mật khẩu không được lưu; ứng dụng hiện chỉ mô phỏng kết nối.</small>
                      </label>
                    )}
                  </>
                )}
                {protocol === 'Local Shell' && (
                  <>
                    <label className="field field-wide">
                      <span>Shell / command</span>
                      <select {...register('command')}>
                        {shellCommands.map((command) => <option key={command} value={command}>{command}</option>)}
                      </select>
                    </label>
                    <label className="field field-wide">
                      <span>Thư mục làm việc <b>*</b></span>
                      <input {...register('workingDirectory')} placeholder="C:\Users\you hoặc /home/you" aria-invalid={Boolean(errors.workingDirectory)} />
                      {fieldError('workingDirectory')}
                    </label>
                  </>
                )}
                {protocol === 'Serial' && (
                  <>
                    <label className="field field-wide">
                      <span>Cổng thiết bị <b>*</b></span>
                      <input {...register('devicePath')} placeholder="COM3 hoặc /dev/ttyUSB0" aria-invalid={Boolean(errors.devicePath)} />
                      {fieldError('devicePath')}
                    </label>
                    <label className="field">
                      <span>Baud rate <b>*</b></span>
                      <input inputMode="numeric" {...register('baudRate')} placeholder="9600" aria-invalid={Boolean(errors.baudRate)} />
                      {fieldError('baudRate')}
                    </label>
                  </>
                )}
                <div className="security-hint field-wide">
                  <span className="security-hint-icon">i</span>
                  <p>Profile chỉ giữ cấu hình kết nối và tham chiếu. Mật khẩu/private key không được ghi vào localStorage.</p>
                </div>
              </div>
            )}

            {tab === 'appearance' && (
              <div className="form-grid">
                <div className="field field-wide">
                  <span>Color scheme</span>
                  <div className="scheme-options" role="group" aria-label="Color scheme">
                    {colorSchemes.map((scheme, index) => (
                      <button
                        type="button"
                        key={scheme}
                        className={`scheme-option scheme-${index}${colorScheme === scheme ? ' selected' : ''}`}
                        aria-pressed={colorScheme === scheme}
                        onClick={() => setValue('colorScheme', scheme, { shouldDirty: true })}
                      >
                        <span className="scheme-preview"><i /><i /><i /></span><span>{scheme}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <label className="field field-wide">
                  <span>Tags <small>Phân tách bằng dấu phẩy</small></span>
                  <input {...register('tags')} placeholder="production, api, aws" />
                </label>
                <label className="field field-wide">
                  <span>Lệnh / script khởi chạy <small>Tùy chọn</small></span>
                  <textarea rows={4} {...register('initialCommand')} placeholder="Ví dụ: cd /srv/app && tail -f logs/app.log" aria-invalid={Boolean(errors.initialCommand)} />
                  {fieldError('initialCommand')}
                  <small className="field-hint">Được lưu như nội dung văn bản; ứng dụng không thực thi lệnh này.</small>
                </label>
              </div>
            )}
          </div>

          <div className="dialog-actions">
            <button type="button" className="button button-quiet" onClick={onClose}>Hủy</button>
            {tab !== 'general' && <button type="button" className="button button-quiet" onClick={() => setTab(tab === 'appearance' ? 'connection' : 'general')}>Quay lại</button>}
            {tab !== 'appearance' ? (
              <button type="button" className="button button-primary" onClick={(event) => {
                event.preventDefault()
                setTab(tab === 'general' ? 'connection' : 'appearance')
              }}>Tiếp tục</button>
            ) : (
              <button type="submit" className="button button-primary" disabled={isSubmitting}>{profile ? 'Lưu thay đổi' : 'Tạo hồ sơ'}</button>
            )}
          </div>
        </form>
      </section>
    </div>
  )
}
