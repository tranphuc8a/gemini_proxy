import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { COLLAPSED_GROUPS_KEY, RECENT_KEY, STORAGE_KEY } from './lib/profiles'

function openCreateDialog() {
  fireEvent.click(screen.getByRole('button', { name: /thêm hồ sơ/i }))
  return screen.getByRole('dialog', { name: 'Tạo hồ sơ mới' })
}

describe('Terminal Profiles', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('creates a validated SSH profile and never persists a typed password', async () => {
    render(<App />)
    const dialog = openCreateDialog()

    fireEvent.change(within(dialog).getByPlaceholderText('Ví dụ: Production Web Server'), { target: { value: 'Demo Node' } })
    fireEvent.change(within(dialog).getByPlaceholderText('Ví dụ: AWS'), { target: { value: 'Testing' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }))

    fireEvent.change(within(dialog).getByPlaceholderText('server.example.com'), { target: { value: 'demo.internal' } })
    fireEvent.change(within(dialog).getByPlaceholderText('ubuntu'), { target: { value: 'tester' } })
    fireEvent.change(within(dialog).getByLabelText('Phương thức xác thực'), { target: { value: 'password' } })
    fireEvent.change(within(dialog).getByPlaceholderText('Chỉ dùng trong phiên form này'), { target: { value: 'never-persist-this' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }))

    fireEvent.change(within(dialog).getByPlaceholderText('production, api, aws'), { target: { value: 'qa, linux' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo hồ sơ' }))

    await screen.findByRole('heading', { name: 'Demo Node' })
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    const created = saved.find((profile: { name: string }) => profile.name === 'Demo Node')
    expect(created.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
    expect(created).toMatchObject({
      protocol: 'SSH',
      group: 'Testing',
      tags: ['qa', 'linux'],
      connectionDetails: { host: 'demo.internal', port: 22, username: 'tester', authType: 'password' },
    })
    expect(JSON.stringify(created)).not.toContain('never-persist-this')
    expect(created.connectionDetails).not.toHaveProperty('password')
  })

  it('validates required fields and takes the user to the errored tab', async () => {
    render(<App />)
    const dialog = openCreateDialog()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo hồ sơ' }))

    await waitFor(() => expect(within(dialog).getByRole('tab', { name: 'Kết nối' })).toHaveAttribute('aria-selected', 'true'))
    expect(within(dialog).getByText('Hãy nhập hostname hoặc địa chỉ IP.')).toBeInTheDocument()
  })

  it('supports local shell fields and persists the appearance settings', async () => {
    render(<App />)
    const dialog = openCreateDialog()
    fireEvent.change(within(dialog).getByPlaceholderText('Ví dụ: Production Web Server'), { target: { value: 'WSL' } })
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Giao thức' }), { target: { value: 'Local Shell' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }))
    fireEvent.change(within(dialog).getByPlaceholderText('C:\\Users\\you hoặc /home/you'), { target: { value: '/home/phuc' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tiếp tục' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dracula' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo hồ sơ' }))

    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'WSL' })])))
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    expect(saved.find((profile: { name: string }) => profile.name === 'WSL')).toMatchObject({
      protocol: 'Local Shell',
      colorScheme: 'Dracula',
      connectionDetails: { command: 'powershell', workingDirectory: '/home/phuc' },
    })
  })

  it('filters by protocol and switches between grid and list', () => {
    render(<App />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Lọc theo giao thức' }), { target: { value: 'Telnet' } })

    expect(screen.getByRole('heading', { name: 'Edge Router' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Production API' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Hiển thị dạng danh sách' }))
    expect(screen.getByRole('button', { name: 'Hiển thị dạng danh sách' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('duplicates a profile with a new UUID and asks for confirmation before deleting', () => {
    render(<App />)
    const original = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')[0]
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn Production API' }))
    fireEvent.click(screen.getByRole('button', { name: 'Nhân bản' }))

    expect(screen.getByRole('heading', { name: 'Production API (copy)' })).toBeInTheDocument()
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    const duplicate = saved.find((profile: { name: string }) => profile.name === 'Production API (copy)')
    expect(duplicate.id).not.toBe(original.id)
    expect(duplicate.connectionDetails).toEqual(original.connectionDetails)

    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn Production API (copy)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Xóa hồ sơ' }))
    expect(screen.getByRole('alertdialog', { name: 'Xóa hồ sơ này?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(screen.getByRole('heading', { name: 'Production API (copy)' })).toBeInTheDocument()
  })

  it('quick-edits an existing profile and deletes only after confirmation', async () => {
    render(<App />)
    const original = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]').find((profile: { name: string }) => profile.name === 'Production API')
    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn Production API' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sửa nhanh' }))

    const dialog = screen.getByRole('dialog', { name: 'Sửa nhanh hồ sơ' })
    fireEvent.change(within(dialog).getByPlaceholderText('Ví dụ: Production Web Server'), { target: { value: 'Updated API' } })
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Giao diện & hành vi' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Dracula' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }))
    await screen.findByRole('heading', { name: 'Updated API' })

    const updated = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]').find((profile: { name: string }) => profile.name === 'Updated API')
    expect(updated.id).toBe(original.id)
    expect(updated).toMatchObject({ colorScheme: 'Dracula', connectionDetails: original.connectionDetails })

    fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn Updated API' }))
    fireEvent.click(screen.getByRole('button', { name: 'Xóa hồ sơ' }))
    const confirmation = screen.getByRole('alertdialog', { name: 'Xóa hồ sơ này?' })
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Xóa hồ sơ' }))
    expect(screen.queryByRole('heading', { name: 'Updated API' })).not.toBeInTheDocument()
  }, 10_000)

  it('does not send unsupported network profiles to the local daemon', () => {
    render(<App />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Connect' })[0])

    expect(screen.getByRole('dialog', { name: 'Production API' })).toBeInTheDocument()
    expect(screen.getByText(/chỉ cho phép Local Shell/i)).toBeInTheDocument()
    expect(screen.getByText('Unsupported protocol')).toBeInTheDocument()
  })

  it('opens the command palette with Ctrl+K and navigates to groups', () => {
    render(<App />)
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })

    const palette = screen.getByRole('dialog', { name: 'Tìm nhanh' })
    fireEvent.click(within(palette).getByRole('button', { name: 'Đi tới Nhóm' }))
    expect(screen.getByRole('heading', { name: 'Nhóm của bạn' })).toBeInTheDocument()
  })

  it('moves through palette matches with arrow keys and connects the selected profile with Enter', () => {
    render(<App />)
    fireEvent.keyDown(window, { key: 'k', metaKey: true })
    const palette = screen.getByRole('dialog', { name: 'Tìm nhanh' })
    const input = within(palette).getByPlaceholderText('Tìm hồ sơ hoặc mở một mục...')
    fireEvent.change(input, { target: { value: 'prod' } })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(screen.getByRole('dialog', { name: 'Production Database' })).toBeInTheDocument()
  })

  it('persists recently connected profiles and collapsible group state', () => {
    render(<App />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Connect' })[0])

    const recent = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')
    expect(recent[0]).toMatchObject({ id: starterProfileId('Production API') })
    fireEvent.click(screen.getByRole('button', { name: 'Đóng workspace terminal' }))

    fireEvent.click(screen.getByRole('button', { name: 'Nhóm Production, 2 hồ sơ' }))
    expect(JSON.parse(window.localStorage.getItem(COLLAPSED_GROUPS_KEY) ?? '[]')).toContain('Production')
    expect(screen.queryByRole('heading', { name: 'Production API' })).not.toBeInTheDocument()
  })

  it('keeps multiple terminal sessions open, switches tabs, and closes one session at a time', () => {
    render(<App />)
    const connectButtons = screen.getAllByRole('button', { name: 'Connect' })
    fireEvent.click(connectButtons[0])
    fireEvent.click(screen.getAllByRole('button', { name: 'Connect' })[1])

    let workspace = screen.getByRole('dialog', { name: 'Production Database' })
    expect(within(workspace).getAllByRole('tab')).toHaveLength(2)
    expect(within(workspace).getByText(/2 PHIÊN/)).toBeInTheDocument()
    fireEvent.click(within(workspace).getByRole('tab', { name: 'Chọn phiên Production API' }))

    workspace = screen.getByRole('dialog', { name: 'Production API' })
    fireEvent.click(within(workspace).getByRole('button', { name: 'Đóng phiên Production API' }))
    expect(screen.getByRole('dialog', { name: 'Production Database' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Chọn phiên Production Database' })).toBeInTheDocument()
  })

  it('does not save credentials in a profile', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /mở tìm nhanh/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Mở Kho bí mật' }))

    expect(screen.getByRole('heading', { name: 'Không lưu bí mật trong profile' })).toBeInTheDocument()
    expect(screen.getByText(/localStorage không được mã hóa/i)).toBeInTheDocument()
  })
})

function starterProfileId(name: string) {
  const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]') as Array<{ id: string; name: string }>
  return saved.find((profile) => profile.name === name)?.id
}
