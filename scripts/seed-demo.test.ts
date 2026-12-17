import { describe, expect, it } from 'vitest'
import { CheckIn, Goal, Group, GroupMember, Profile, Session } from '../shared/types'
import { toItems } from './seed-demo'
import { DEMO_USER_ID, buildDemoData } from './seed-demo-data'

const today = '2026-12-17'
const d = buildDemoData(today)
const addDays = (date: string, n: number) => {
  const x = new Date(`${date}T00:00:00Z`)
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}

describe('buildDemoData', () => {
  it('is deterministic', () => {
    expect(buildDemoData(today)).toEqual(d)
  })

  it('every record matches the shared schemas and is labelled sample', () => {
    d.profiles.forEach((p) => {
      expect(Profile.parse(p).sample).toBe(true)
      expect(p.name).toMatch(/\(sample\)/)
    })
    d.goals.forEach((g) => Goal.parse(g))
    d.sessions.forEach((s) => Session.parse(s))
    d.checkIns.forEach((c) => CheckIn.parse(c))
    expect(Group.parse(d.group).sample).toBe(true)
    d.members.forEach((m) => GroupMember.parse(m))
  })

  it('demo user: 4 sessions per week for 5 weeks, then 1 in the latest week', () => {
    const mine = d.sessions.filter((s) => s.userId === DEMO_USER_ID)
    const perWeek = Array.from({ length: 6 }, (_, w) => {
      const from = addDays(today, -42 + w * 7)
      const to = addDays(from, 6)
      return mine.filter((s) => s.date >= from && s.date <= to).length
    })
    expect(perWeek).toEqual([4, 4, 4, 4, 4, 1])
    expect(mine.every((s) => s.date < today)).toBe(true)
  })

  it('has 3 sample friends in one group with the demo user', () => {
    expect(d.profiles).toHaveLength(4)
    expect(d.members).toHaveLength(4)
    expect(d.group.memberCount).toBe(4)
  })

  it('stores no raw coordinates on check-ins', () => {
    d.checkIns.forEach((c) => {
      expect(c).not.toHaveProperty('lat')
      expect(c).not.toHaveProperty('lng')
    })
  })

  it('toItems keys every record', () => {
    const items = toItems(d)
    expect(items.every((i) => typeof i.pk === 'string' && typeof i.sk === 'string')).toBe(true)
    expect(new Set(items.map((i) => `${i.pk}|${i.sk}`)).size).toBe(items.length)
  })
})
