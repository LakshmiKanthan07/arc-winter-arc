import { useCallback, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useApi } from '../api/context'
import type { LeaderboardEntry, LeaderboardMetric } from '../api/types.tmp'
import { AsyncView } from '../components/AsyncView'
import { groupCreateSchema, groupJoinSchema } from '../forms/schemas'
import { errorText } from '../lib/geo'

const input = 'rounded-lg border border-navy/20 bg-white p-3'

/** Groups (F15): your groups, create, join by code. */
export function Groups() {
  const api = useApi()
  const [version, setVersion] = useState(0)
  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="font-heading text-4xl font-bold uppercase">Groups</h1>
      <AsyncView
        key={version}
        load={api.listGroups}
        isEmpty={(g) => g.length === 0}
        empty={<p className="text-navy/70">No groups yet. Create one or join a friend’s.</p>}
      >
        {(groups) => (
          <ul className="flex flex-col gap-2" data-testid="group-list">
            {groups.map((g) => (
              <li key={g.groupId}>
                <Link
                  to={`/groups/${g.groupId}`}
                  className="flex justify-between rounded-xl bg-white p-4 font-semibold"
                >
                  {g.name}
                  <span className="text-right text-sm text-navy/60">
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
        className="flex flex-col gap-2 rounded-xl bg-white p-4"
      >
        <h2 className="font-semibold">Join with a code</h2>
        <input
          name="inviteCode"
          placeholder="Invite code"
          autoCapitalize="characters"
          maxLength={6}
          data-testid="join-code"
          className={`${input} uppercase`}
        />
        <input
          name="displayName"
          placeholder="Your name in this group"
          maxLength={30}
          data-testid="join-name"
          className={input}
        />
        <button
          type="submit"
          disabled={busy}
          data-testid="join-submit"
          className="min-h-11 rounded-lg bg-action font-semibold text-white disabled:opacity-60"
        >
          Join
        </button>
      </form>
      <form
        onSubmit={(e) => submit(e, 'create')}
        noValidate
        className="flex flex-col gap-2 rounded-xl bg-white p-4"
      >
        <h2 className="font-semibold">Create a group</h2>
        <input
          name="name"
          placeholder="Group name"
          maxLength={40}
          data-testid="create-name"
          className={input}
        />
        <input
          name="displayName"
          placeholder="Your name in this group"
          maxLength={30}
          data-testid="create-display-name"
          className={input}
        />
        <button
          type="submit"
          disabled={busy}
          data-testid="create-submit"
          className="min-h-11 rounded-lg bg-navy font-semibold text-white disabled:opacity-60"
        >
          Create
        </button>
      </form>
      {error && (
        <p role="alert" data-testid="group-error" className="text-fire">
          {error}
        </p>
      )}
      <p className="text-xs text-navy/60">
        Friends see only your display name, streak, consistency and Determination Score. Never your
        risk, sleep, motivation or logs.
      </p>
    </>
  )
}

const TABS: { metric: LeaderboardMetric; label: string; value(e: LeaderboardEntry): string }[] = [
  { metric: 'streak', label: 'Streak', value: (e) => `${e.streak}` },
  { metric: 'consistency', label: 'Consistency', value: (e) => `${Math.round(e.consistencyPct)}%` },
  { metric: 'determination', label: 'Determination', value: (e) => `${e.determinationScore}` },
]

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
      <Link to="/groups" className="font-semibold text-action">
        ← Groups
      </Link>
      <div
        role="tablist"
        aria-label="Rank by"
        className="grid grid-cols-3 gap-1 rounded-xl bg-white p-1"
      >
        {TABS.map((t) => (
          <button
            key={t.metric}
            role="tab"
            type="button"
            aria-selected={t.metric === metric}
            onClick={() => setMetric(t.metric)}
            data-testid={`board-tab-${t.metric}`}
            className={`min-h-11 rounded-lg text-sm font-semibold ${t.metric === metric ? 'bg-action text-white' : ''}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <AsyncView load={load} isEmpty={(b) => b.entries.length === 0} empty={<p>No members yet.</p>}>
        {(b) => (
          <>
            <h1 className="font-heading text-3xl font-bold uppercase">{b.group.name}</h1>
            <ol data-testid="leaderboard" className="flex flex-col gap-2">
              {b.entries.map((e) => (
                <li
                  key={`${e.rank}-${e.displayName}`}
                  data-testid="leaderboard-row"
                  className={`flex items-center gap-3 rounded-xl p-3 ${e.isMe ? 'bg-action/10 font-semibold' : 'bg-white'}`}
                >
                  <span className="w-6 font-heading text-xl font-bold">{e.rank}</span>
                  <span className="flex-1">
                    {e.displayName}
                    {e.isMe && ' (you)'}
                  </span>
                  <span className="font-heading text-2xl font-bold">{tab.value(e)}</span>
                </li>
              ))}
            </ol>
            {metric === 'determination' && (
              <p className="text-xs text-navy/60">
                Only check-ins with a face-verified set that day count here.
              </p>
            )}
          </>
        )}
      </AsyncView>
      <button
        type="button"
        onClick={leave}
        data-testid="leave-group"
        className="font-semibold text-fire"
      >
        Leave group
      </button>
      {leaveError && <p role="alert">{leaveError}</p>}
    </section>
  )
}
