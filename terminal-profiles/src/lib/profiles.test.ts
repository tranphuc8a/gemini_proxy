import { beforeEach, describe, expect, it } from 'vitest'
import { createProfileId, filterProfiles, formValuesFromProfile, loadProfiles, moveProfile, profileFromDraft, saveProfiles, starterProfiles, STORAGE_KEY } from './profiles'

describe('profile storage and filtering', () => {
  beforeEach(() => window.localStorage.clear())

  it('loads starter profiles when there is no saved workspace', () => {
    expect(loadProfiles()).toEqual({ profiles: starterProfiles, shouldPersist: true })
  })

  it('returns a visible warning instead of silently accepting malformed saved data', () => {
    window.localStorage.setItem(STORAGE_KEY, '{bad json')
    expect(loadProfiles()).toMatchObject({
      profiles: starterProfiles,
      shouldPersist: false,
      error: expect.stringContaining('Không thể đọc'),
    })
  })

  it('filters profiles by query, group, and protocol together', () => {
    expect(filterProfiles(starterProfiles, 'prod', 'Production', 'SSH').map((profile) => profile.name))
      .toEqual(['Production API', 'Production Database'])
    expect(filterProfiles(starterProfiles, '', 'Production', 'Telnet')).toEqual([])
  })

  it('moves profiles between groups and inserts them at the requested position', () => {
    const order = starterProfiles.map((profile) => profile.id)
    const api = starterProfiles.find((profile) => profile.name === 'Production API')!
    const build = starterProfiles.find((profile) => profile.name === 'Build Runner')!
    const moved = moveProfile(starterProfiles, order, api.id, 'Development', build.id)

    expect(moved.profiles.find((profile) => profile.id === api.id)?.group).toBe('Development')
    expect(moved.order.indexOf(api.id)).toBe(moved.order.indexOf(build.id) - 1)
  })

  it('appends a profile to a dropped group and preserves group order', () => {
    const order = starterProfiles.map((profile) => profile.id)
    const api = starterProfiles.find((profile) => profile.name === 'Production API')!
    const build = starterProfiles.find((profile) => profile.name === 'Build Runner')!
    const moved = moveProfile(starterProfiles, order, api.id, 'Development')

    expect(moved.profiles.find((profile) => profile.id === api.id)?.group).toBe('Development')
    expect(moved.order.indexOf(api.id)).toBe(moved.order.indexOf(build.id) + 1)
  })

  it('reorders profiles dropped onto another profile in the same group', () => {
    const order = starterProfiles.map((profile) => profile.id)
    const api = starterProfiles.find((profile) => profile.name === 'Production API')!
    const database = starterProfiles.find((profile) => profile.name === 'Production Database')!
    const moved = moveProfile(starterProfiles, order, database.id, 'Production', api.id)

    expect(moved.profiles.find((profile) => profile.id === database.id)?.group).toBe('Production')
    expect(moved.order.indexOf(database.id)).toBeLessThan(moved.order.indexOf(api.id))
  })

  it('persists the connection model without credential fields', () => {
    saveProfiles(starterProfiles)
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    expect(stored).toHaveLength(starterProfiles.length)
    expect(stored[0].connectionDetails).not.toHaveProperty('password')
    expect(stored[0].connectionDetails).not.toHaveProperty('privateKey')
  })

  it('stores a credential reference but strips the transient password from a key-auth profile', () => {
    const draft = formValuesFromProfile()
    draft.name = 'Key-auth server'
    draft.host = 'key.example.test'
    draft.username = 'operator'
    draft.authType = 'key'
    draft.keyId = 'os-vault:prod-key'
    draft.password = 'temporary-password'

    const profile = profileFromDraft(draft, createProfileId(), new Date().toISOString())
    expect(profile.connectionDetails).toMatchObject({ authType: 'key', keyId: 'os-vault:prod-key' })
    expect(JSON.stringify(profile)).not.toContain('temporary-password')
  })

  it('migrates legacy profiles to UUID-based nested details and discards legacy secret fields', () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([{
      id: 'legacy-id',
      name: 'Legacy server',
      host: 'legacy.example.test',
      port: '2222',
      protocol: 'SSH',
      group: 'Old group',
      username: 'operator',
      description: 'legacy',
      color: 'blue',
      favorite: true,
      updatedAt: '2026-01-01T00:00:00.000Z',
      password: 'legacy-secret',
      privateKey: 'legacy-private-key',
    }]))

    const loaded = loadProfiles()
    expect(loaded.shouldPersist).toBe(true)
    expect(loaded.profiles[0]).toMatchObject({
      name: 'Legacy server',
      protocol: 'SSH',
      connectionDetails: { host: 'legacy.example.test', port: 2222, username: 'operator', authType: 'agent' },
    })
    expect(loaded.profiles[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
    expect(JSON.stringify(loaded.profiles[0])).not.toContain('legacy-secret')
    expect(JSON.stringify(loaded.profiles[0])).not.toContain('legacy-private-key')
  })
})
