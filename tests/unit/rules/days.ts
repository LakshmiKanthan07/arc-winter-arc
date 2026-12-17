// Builds day lists from a compact pattern, oldest → newest, starting 2026-12-01 (sample dates).
//   x = planned + completed   o = planned + missed   . = rest (not planned)
//   + = unplanned session     p = planned today, not over yet
export interface PatternDay {
  date: string
  planned: boolean
  completed: boolean
  pending?: boolean
}

export function days(pattern: string): PatternDay[] {
  return [...pattern].map((c, i) => {
    const d = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10)
    if (!'xo.+p'.includes(c)) throw new Error(`bad pattern char ${c}`)
    return {
      date: d,
      planned: c === 'x' || c === 'o' || c === 'p',
      completed: c === 'x' || c === '+',
      ...(c === 'p' ? { pending: true } : {}),
    }
  })
}
