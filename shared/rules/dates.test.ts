import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, localDate, localHour, weekStart, weekdayOf } from './dates'

describe('dates', () => {
  it('localDate uses the user timezone, not UTC', () => {
    const at = new Date('2026-12-17T20:00:00Z') // 01:30 on the 18th in Kolkata
    expect(localDate('Asia/Kolkata', at)).toBe('2026-12-18')
    expect(localDate('America/New_York', at)).toBe('2026-12-17')
  })
  it('addDays crosses month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('daysBetween counts calendar days', () => {
    expect(daysBetween('2026-12-01', '2026-12-17')).toBe(16)
    expect(daysBetween('2026-12-17', '2026-12-01')).toBe(-16)
  })
})

describe('week helpers', () => {
  it('localHour in the user timezone', () => {
    expect(localHour('Asia/Kolkata', new Date('2026-12-17T01:59:00Z'))).toBe(7)
    expect(localHour('Asia/Kolkata', new Date('2026-12-17T02:30:00Z'))).toBe(8)
  })
  it('weekStart is the Monday', () => {
    expect(weekStart('2026-12-17')).toBe('2026-12-14') // Thursday
    expect(weekStart('2026-12-14')).toBe('2026-12-14')
    expect(weekStart('2026-12-20')).toBe('2026-12-14') // Sunday
    expect(weekdayOf('2026-12-20')).toBe(0)
  })
})
