import { beforeEach, describe, expect, it } from 'vitest'
import { decodeProfileImport, encodeProfileExport, parseSshConfig } from './dataTransfer'
import { starterProfiles } from './profiles'

describe('terminal profile data transfer', () => {
  beforeEach(() => window.localStorage.clear())

  it('exports only safe profile fields and masks connection identifiers when requested', async () => {
    const text = await encodeProfileExport(starterProfiles, { maskIdentifiers: true })
    const exported = JSON.parse(text)
    const sshProfile = exported.profiles.find((profile: { protocol: string }) => profile.protocol === 'SSH')

    expect(sshProfile.connectionDetails).toMatchObject({
      host: 'host-1.example.invalid',
      username: 'masked-user',
    })
    expect(JSON.stringify(exported)).not.toContain('api-01.prod.internal')
    expect(JSON.stringify(exported)).not.toContain('password')
  })

  it('imports valid profile JSON without permitting extra credential fields', async () => {
    const text = await encodeProfileExport(starterProfiles, { maskIdentifiers: false })
    const profiles = await decodeProfileImport(text)

    expect(profiles).toEqual(starterProfiles)
    expect(JSON.stringify(profiles)).not.toContain('privateKey')
  })

  it('encrypts and decrypts exports and rejects an incorrect passphrase', async () => {
    const encrypted = await encodeProfileExport(starterProfiles, {
      maskIdentifiers: false,
      passphrase: 'correct horse battery staple',
    })
    expect(JSON.parse(encrypted).algorithm).toBe('AES-256-GCM')
    await expect(decodeProfileImport(encrypted, 'correct horse battery staple')).resolves.toEqual(starterProfiles)
    await expect(decodeProfileImport(encrypted, 'wrong passphrase')).rejects.toThrow(/passphrase sai/i)
  })

  it('imports specific SSH config hosts and stores identity files as references only', () => {
    const profiles = parseSshConfig(`
Host *
  User ubuntu
  Port 2222

Host production
  HostName prod.example.test
  IdentityFile ~/.ssh/prod_key

Host staging
  HostName stage.example.test
`)

    expect(profiles).toHaveLength(2)
    expect(profiles[0]).toMatchObject({
      name: 'production',
      connectionDetails: {
        host: 'prod.example.test',
        port: 2222,
        username: 'ubuntu',
        authType: 'key',
        keyId: '~/.ssh/prod_key',
      },
    })
    expect(profiles[1].connectionDetails).toMatchObject({
      host: 'stage.example.test',
      port: 2222,
      username: 'ubuntu',
      authType: 'agent',
    })
    expect(JSON.stringify(profiles)).not.toContain('PRIVATE KEY')
  })
})
