import { z } from 'zod'
import { authTypes, colorSchemes, profileIcons, protocols, shellCommands } from '../types'

export const profileSchema = z.object({
  name: z.string().trim().min(1, 'Hãy nhập tên hồ sơ.').max(80, 'Tên hồ sơ tối đa 80 ký tự.'),
  group: z.string().trim().min(1, 'Hãy chọn hoặc nhập tên nhóm.').max(60, 'Tên nhóm tối đa 60 ký tự.'),
  protocol: z.enum(protocols),
  icon: z.enum(profileIcons),
  isFavorite: z.boolean(),
  host: z.string(),
  port: z.string(),
  username: z.string(),
  authType: z.enum(authTypes),
  password: z.string(),
  keyId: z.string(),
  command: z.enum(shellCommands),
  workingDirectory: z.string(),
  devicePath: z.string(),
  baudRate: z.string(),
  colorScheme: z.enum(colorSchemes),
  tags: z.string(),
  initialCommand: z.string().max(500, 'Lệnh khởi chạy tối đa 500 ký tự.'),
}).superRefine((values, context) => {
  if (values.protocol === 'SSH' || values.protocol === 'Telnet') {
    if (!values.host.trim()) {
      context.addIssue({ code: 'custom', path: ['host'], message: 'Hãy nhập hostname hoặc địa chỉ IP.' })
    }
    if (!/^\d+$/.test(values.port) || Number(values.port) < 1 || Number(values.port) > 65535) {
      context.addIssue({ code: 'custom', path: ['port'], message: 'Cổng phải là số từ 1 đến 65535.' })
    }
    if (!values.username.trim()) {
      context.addIssue({ code: 'custom', path: ['username'], message: 'Hãy nhập tên người dùng.' })
    }
    if (values.authType === 'key' && !values.keyId.trim()) {
      context.addIssue({ code: 'custom', path: ['keyId'], message: 'Hãy nhập ID tham chiếu private key.' })
    }
  }

  if (values.protocol === 'Local Shell' && !values.workingDirectory.trim()) {
    context.addIssue({ code: 'custom', path: ['workingDirectory'], message: 'Hãy nhập thư mục làm việc.' })
  }

  if (values.protocol === 'Serial' && !values.devicePath.trim()) {
    context.addIssue({ code: 'custom', path: ['devicePath'], message: 'Hãy nhập cổng serial hoặc đường dẫn thiết bị.' })
  }
  if (values.protocol === 'Serial' && (!/^\d+$/.test(values.baudRate) || Number(values.baudRate) < 1)) {
    context.addIssue({ code: 'custom', path: ['baudRate'], message: 'Baud rate phải là số nguyên dương.' })
  }
})

export type ValidatedProfileForm = z.infer<typeof profileSchema>
