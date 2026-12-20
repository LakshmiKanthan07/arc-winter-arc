import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import type { SeasonRecap } from '../../shared/rules/recap'
import { useApi } from '../api/context'
import { AsyncView } from '../components/AsyncView'
import { shortDate } from '../lib/progress'
import { BADGE_TEXT, plural, recapRows as rows, shareText } from '../lib/recap'

/** Winter Arc recap: the season so far and five milestone badges. Rules, not AI: every number is a count. */
export function Recap() {
  const api = useApi()
  const load = useCallback(() => api.getRecap(), [api])
  return (
    <section className="flex flex-col gap-5 p-4">
      <Link to="/progress" className="flex min-h-11 items-center self-start text-primary">
        ← Progress
      </Link>
      <h1 className="stat text-5xl">Your Winter Arc</h1>
      <AsyncView
        load={load}
        isEmpty={(r) => r.sessions === 0 && r.checkIns === 0}
        empty={
          <div className="flex flex-col gap-3 rounded-xl bg-surface p-4">
            <p>Your recap fills in as you train. Log a workout and it starts here.</p>
            <Link
              to="/log"
              className="flex min-h-11 items-center justify-center rounded-lg bg-primary font-semibold text-canvas"
            >
              Log a workout
            </Link>
          </div>
        }
      >
        {(r) => <RecapContent r={r} />}
      </AsyncView>
    </section>
  )
}

function RecapContent({ r }: { r: SeasonRecap }) {
  const earned = r.badges.filter((b) => b.earnedOn).length
  return (
    <>
      <div data-testid="recap-hero" className="rounded-xl bg-surface p-5">
        <p className="stat text-8xl leading-none text-primary">{r.sessions}</p>
        <p className="mt-1 text-lg">
          {r.sessions === 1 ? 'session' : 'sessions'} since {shortDate(r.seasonStart)}
        </p>
        <p className="text-muted">{plural(r.days, 'day')} into your Winter Arc</p>
      </div>

      <dl
        data-testid="recap-stats"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line"
      >
        {rows(r).map(([label, value]) => (
          <div key={label} className="flex flex-col bg-surface p-3">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-heading text-xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="badges-h" className="flex flex-col gap-2">
        <h2 id="badges-h" className="font-heading text-2xl font-semibold">
          Badges{' '}
          <span className="text-muted">
            {earned} of {r.badges.length}
          </span>
        </h2>
        <ul data-testid="badges" className="flex flex-col gap-2">
          {r.badges.map((b) => (
            <li
              key={b.id}
              data-testid={`badge-${b.id}`}
              data-earned={b.earnedOn !== null}
              className={`flex items-center gap-3 rounded-xl p-3 ${b.earnedOn ? 'bg-surface' : 'border border-dashed border-muted/60'}`}
            >
              <span
                aria-hidden
                className={`grid size-10 shrink-0 place-items-center rounded-full font-heading text-lg font-bold ${b.earnedOn ? 'bg-secondary text-canvas' : 'bg-canvas text-muted'}`}
              >
                {b.earnedOn ? '✓' : '·'}
              </span>
              <div className="flex flex-col">
                <span className="font-semibold">{BADGE_TEXT[b.id].name}</span>
                <span className="text-sm text-muted">
                  {b.earnedOn
                    ? `Earned ${shortDate(b.earnedOn)}`
                    : `Not yet. ${BADGE_TEXT[b.id].how}`}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <ShareRecap r={r} />
      <p className="text-sm text-muted">
        Counts of your own logs and check-ins, worked out by simple rules. Nothing private goes on
        the share card.
      </p>
    </>
  )
}

function ShareRecap({ r }: { r: SeasonRecap }) {
  const [msg, setMsg] = useState<string | null>(null)
  async function share() {
    setMsg(null)
    const text = shareText(r)
    if (navigator.share) {
      try {
        await navigator.share({ title: 'My Winter Arc', text })
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setMsg('Couldn’t open sharing. Try again.')
      }
      return
    }
    const url = cardPng(r)
    if (!url) return setMsg('Sharing isn’t available in this browser.')
    const a = document.createElement('a')
    a.href = url
    a.download = 'winter-arc-recap.png'
    a.click()
    setMsg('Recap card saved as an image.')
  }
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        data-testid="recap-share"
        onClick={share}
        className="min-h-11 rounded-lg bg-primary font-semibold text-canvas"
      >
        Share my recap
      </button>
      {msg && (
        <p role="status" data-testid="recap-share-message" className="text-sm">
          {msg}
        </p>
      )}
    </div>
  )
}

/** A 1080×1350 PNG of the recap (fallback when the Web Share API is missing). */
function cardPng(r: SeasonRecap): string | null {
  const c = document.createElement('canvas')
  c.width = 1080
  c.height = 1350
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#101214'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = '#F5F5F0'
  ctx.font = '700 72px "Barlow Condensed", sans-serif'
  ctx.fillText('MY WINTER ARC', 80, 150)
  ctx.font = '700 260px "Barlow Condensed", sans-serif'
  ctx.fillStyle = '#C7FF3D'
  ctx.fillText(String(r.sessions), 80, 420)
  ctx.fillStyle = '#F5F5F0'
  ctx.font = '500 44px Barlow, sans-serif'
  ctx.fillText(`sessions since ${shortDate(r.seasonStart)}`, 80, 490)
  let y = 590
  for (const [k, v] of rows(r).filter(([, v]) => !/^None/.test(v))) {
    ctx.fillStyle = '#92999B'
    ctx.fillText(k, 80, y)
    ctx.fillStyle = '#F5F5F0'
    ctx.fillText(v, 600, y)
    y += 64
  }
  ctx.fillStyle = '#92999B'
  ctx.fillText('Badges', 80, y)
  ctx.fillStyle = '#F5F5F0'
  ctx.fillText(`${r.badges.filter((b) => b.earnedOn).length} of ${r.badges.length}`, 600, y)
  ctx.fillStyle = '#FF6B35'
  ctx.fillRect(80, 1230, 920, 6)
  ctx.fillStyle = '#F5F5F0'
  ctx.font = '600 40px Barlow, sans-serif'
  ctx.fillText('ARC: Don’t just start your Winter Arc. Finish it.', 80, 1295)
  return c.toDataURL('image/png')
}
