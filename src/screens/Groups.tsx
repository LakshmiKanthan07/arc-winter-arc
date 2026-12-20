import { useCallback, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useApi } from '../api/context'
import type { LeaderboardEntry, LeaderboardMetric } from '../api/types'
import { AsyncView } from '../components/AsyncView'
import { groupCreateSchema, groupJoinSchema } from '../forms/schemas'
import { errorText } from '../lib/geo'

const input = 'rounded-lg border border-muted/60 bg-canvas p-3 text-base font-normal'

/** Groups (F15): your groups, create, join by code. */
export function Groups() {
  const api = useApi()
  const [version, setVersion] = useState(0)
  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="stat text-5xl">Groups</h1>
      <AsyncView
        key={version}
        load={api.listGroups}
        isEmpty={(g) => g.length === 0}
        empty={<p className="text-muted">No groups yet. Create one or join a friend’s.</p>}
      >
        {(groups) => (
          <ul className="flex flex-col gap-2" data-testid="group-list">
            {groups.map((g) => (
              <li key={g.groupId}>
                <Link
                  to={`/groups/${g.groupId}`}
                  className="flex justify-between rounded-xl bg-surface p-4 font-semibold"
                >
                  {g.name}
                  <span className="text-right text-sm text-muted">
                    {g.memberCount} members
                    <span className="block" data-testid="invite-code">
                      Code {g.inviteCode}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </AsyncView>
      <GroupForms onChange={() => setVersion((v) => v + 1)} />
    </section>
  )
}

function GroupForms({ onChange }: { onChange(): void }) {
  const api = useApi()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Opened from an invite link (/groups?join=CODE): pre-fill the code.
  const [params] = useSearchParams()
  const invited = params.get('join')?.toUpperCase().slice(0, 6) ?? ''

  async function submit(e: FormEvent<HTMLFormElement>, kind: 'create' | 'join') {
    e.preventDefault()
    const fd = Object.fromEntries(new FormData(e.currentTarget))
    const parsed =
      kind === 'create' ? groupCreateSchema.safeParse(fd) : groupJoinSchema.safeParse(fd)
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the form')
    setError(null)
    setBusy(true)
    try {
      const g =
        'inviteCode' in parsed.data
          ? await api.joinGroup(parsed.data)
          : await api.createGroup(parsed.data)
      onChange()
      navigate(`/groups/${g.groupId}`)
    } catch (err) {
      setError(
        errorText(err, {
          not_found: 'No group with that code.',
          group_full: 'That group is full (20 members).',
        }),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <form
        onSubmit={(e) => submit(e, 'join')}
        noValidate
        className="flex flex-col gap-2 rounded-xl bg-surface p-4"
      >
        <h2 className="font-semibold">Join with a code</h2>
        {invited && (
          <p data-testid="join-invited" className="text-sm">
            You’re invited to a group. Add your name and tap Join.
          </p>
        )}
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Invite code
          <input
            name="inviteCode"
            defaultValue={invited}
            autoCapitalize="characters"
            maxLength={6}
            data-testid="join-code"
            className={`${input} uppercase`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Your name in this group
          <input name="displayName" maxLength={30} data-testid="join-name" className={input} />
        </label>
        <button
          type="submit"
          disabled={busy}
          data-testid="join-submit"
          className="min-h-11 rounded-lg bg-primary font-semibold text-canvas disabled:opacity-60"
        >
          Join
        </button>
      </form>
      <form
        onSubmit={(e) => submit(e, 'create')}
        noValidate
        className="flex flex-col gap-2 rounded-xl bg-surface p-4"
      >
        <h2 className="font-semibold">Create a group</h2>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Group name
          <input name="name" maxLength={40} data-testid="create-name" className={input} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Your name in this group
          <input
            name="displayName"
            maxLength={30}
            data-testid="create-display-name"
            className={input}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          data-testid="create-submit"
          className="min-h-11 rounded-lg bg-line font-semibold disabled:opacity-60"
        >
          Create
        </button>
      </form>
      {error && (
        <p role="alert" data-testid="group-error" className="text-secondary">
          {error}
        </p>
      )}
      <p className="text-xs text-muted">
        Friends see only your display name, streak, consistency and Determination Score. Never your
        risk, sleep, motivation or logs.
      </p>
    </>
  )
}

const TABS: {
  metric: LeaderboardMetric
  label: string
  num(e: LeaderboardEntry): number
  value(e: LeaderboardEntry): string
  unit: string
  rule: string
}[] = [
  {
    metric: 'streak',
    label: 'Streak',
    num: (e) => e.streak,
    value: (e) => `${e.streak}`,
    unit: 'days',
    rule: 'Planned sessions done in a row. Planned rest days never break it.',
  },
  {
    metric: 'consistency',
    label: 'Consistency',
    num: (e) => e.consistencyPct,
    value: (e) => `${Math.round(e.consistencyPct)}%`,
    unit: '',
    rule: 'Share of planned sessions done in the last 14 days.',
  },
  {
    metric: 'determination',
    label: 'Determination',
    num: (e) => e.determinationScore,
    value: (e) => `${e.determinationScore}`,
    unit: 'pts',
    rule: 'Gym check-ins this week, with cold and early bonuses. Only check-ins with a camera-verified set that day count here.',
  },
]

const inviteLink = (code: string, origin = location.origin) =>
  `${origin}/groups?join=${encodeURIComponent(code)}`

/** Group name and a "Copy invite link" button (the link opens Groups with the code filled in). */
function GroupHeader({ id }: { id: string }) {
  const api = useApi()
  const [copied, setCopied] = useState<string | null>(null)
  return (
    <AsyncView load={api.listGroups}>
      {(groups) => {
        const g = groups.find((x) => x.groupId === id)
        if (!g) return null
        const link = inviteLink(g.inviteCode)
        return (
          <div>
            <h1 className="stat text-4xl">{g.name}</h1>
            <button
              type="button"
              data-testid="copy-invite"
              onClick={() =>
                navigator.clipboard
                  .writeText(link)
                  .then(() => setCopied('Invite link copied.'))
                  .catch(() => setCopied(`Copy this link: ${link}`))
              }
              className="mt-2 min-h-11 rounded-lg border border-primary px-4 font-semibold text-primary"
            >
              Copy invite link
            </button>
            {copied && (
              <p role="status" data-testid="copy-invite-message" className="mt-1 text-sm break-all">
                {copied}
              </p>
            )}
          </div>
        )
      }}
    </AsyncView>
  )
}

/** Leaderboard for one group, three ranking tabs. */
export function GroupBoard() {
  const api = useApi()
  const navigate = useNavigate()
  const { id = '' } = useParams()
  const [metric, setMetric] = useState<LeaderboardMetric>('streak')
  const [leaveError, setLeaveError] = useState<string | null>(null)
  const load = useCallback(() => api.getLeaderboard(id, metric), [api, id, metric])
  const tab = TABS.find((t) => t.metric === metric)!

  async function leave() {
    try {
      await api.leaveGroup(id)
      navigate('/groups', { replace: true })
    } catch (e) {
      setLeaveError(errorText(e))
    }
  }

  return (
    <section className="flex flex-col gap-4 p-4">
      <Link to="/groups" className="font-semibold text-primary">
        ← Groups
      </Link>
      <GroupHeader id={id} />
      <div
        role="tablist"
        aria-label="Rank by"
        className="grid grid-cols-3 gap-1 rounded-xl bg-surface p-1"
      >
        {TABS.map((t) => (
          <button
            key={t.metric}
            role="tab"
            type="button"
            aria-selected={t.metric === metric}
            onClick={() => setMetric(t.metric)}
            data-testid={`board-tab-${t.metric}`}
            className={`min-h-11 rounded-lg text-sm font-semibold ${t.metric === metric ? 'bg-primary text-canvas' : ''}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <AsyncView load={load} isEmpty={(b) => b.entries.length === 0} empty={<p>No members yet.</p>}>
        {(b) => (
          <>
            <ol
              data-testid="leaderboard"
              className="divide-y divide-line overflow-hidden rounded-xl bg-surface"
            >
              {b.entries.map((e) => {
                const top = Math.max(...b.entries.map(tab.num), 0)
                const share = top > 0 ? tab.num(e) / top : 0
                return (
                  <li
                    key={`${e.rank}-${e.displayName}`}
                    data-testid="leaderboard-row"
                    className={`p-3 ${e.isMe ? 'border-l-4 border-primary bg-primary/5' : ''}`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`stat flex size-8 items-center justify-center rounded-full text-lg ${e.rank === 1 ? 'bg-secondary text-canvas' : 'bg-canvas'}`}
                      >
                        {e.rank}
                      </span>
                      <span className={`flex-1 ${e.isMe ? 'font-semibold' : ''}`}>
                        {e.displayName}
                        {e.isMe && ' (you)'}
                      </span>
                      <span className="stat text-3xl">
                        {tab.value(e)}
                        {tab.unit && (
                          <span className="ml-1 text-sm font-semibold not-italic text-muted">
                            {tab.unit}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-line" aria-hidden>
                      <div
                        className={`h-full rounded-full ${e.rank === 1 ? 'bg-secondary' : 'bg-primary'} motion-safe:transition-[width] motion-safe:duration-500`}
                        style={{ width: `${Math.round(share * 100)}%` }}
                      />
                    </div>
                  </li>
                )
              })}
            </ol>
            <p className="text-xs text-muted" data-testid="board-rule">
              {tab.rule} Simple rules, not AI. Friends see only these numbers.
            </p>
          </>
        )}
      </AsyncView>
      <button
        type="button"
        onClick={leave}
        data-testid="leave-group"
        className="font-semibold text-secondary"
      >
        Leave group
      </button>
      {leaveError && <p role="alert">{leaveError}</p>}
    </section>
  )
}
