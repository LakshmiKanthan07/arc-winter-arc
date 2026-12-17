import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, localDate } from './dates'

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
