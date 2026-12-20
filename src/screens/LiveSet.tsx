import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useApi } from '../api/context'
import { demoControls, isDemo } from '../demo'
import type { CheckIn, Exercise, FaceCheck, Profile, SetInput } from '../api/types'
import { localDate } from '../forms/schemas'
import { FireCanvas } from '../fx/FireCanvas'
import type { PoseFrame } from '../fx/flames'
import { emptyRun, onRep, type Run } from '../fx/run'
import { Liveness } from '../face/Liveness'
import { pointRows, rememberCheckIn } from '../lib/checkin'
import { getPosition } from '../lib/geo'
import { suggestedTarget } from '../../shared/rules/body'
import { addSet, checkedInToday, livenessDone, markLiveness } from '../lib/todaySets'
import { captureStill, loadLandmarker, startCamera, stopCamera } from '../pose/camera'
import { initialTrack, track, type TrackState } from '../pose/tracker'

const EXERCISES: { key: Exercise; label: string; tip: string }[] = [
  { key: 'squat', label: 'Squats', tip: 'Stand side-on to the camera, whole body in view.' },
  { key: 'pushup', label: 'Push-ups', tip: 'Phone on the floor, side-on, whole body in view.' },
  { key: 'curl', label: 'Curls', tip: 'Stand side-on, working arm towards the camera.' },
]

const UNVERIFIED_TEXT: Record<string, string> = {
  second_person: 'Someone else is in view, so this set will be unverified.',
  tracking_lost: 'Tracking was lost for a moment, so this set will be unverified.',
  face_mismatch: 'Face didn’t match, so this set will be unverified.',
  no_face_enrolled: 'No face enrolled, so this set will be unverified.',
  liveness_failed: 'Face check failed, so this set will be unverified.',
  check_error: 'Face check couldn’t run, so this set will be unverified.',
  check_reused: 'That face check was already used for another set, so this set will be unverified.',
  no_consent: 'Face checks are off, so this set will be unverified.',
}

type Phase = 'pick' | 'liveness' | 'starting' | 'live' | 'timer' | 'review'
type Face = { status: 'none' } | { status: 'checking' } | ({ status: 'done' } & FaceCheck)
type Gym =
  | { status: 'setup' }
  | { status: 'checking' }
  | { status: 'done'; ok: boolean; text: string; detail?: string }

const STILL_COUNTS = ' — workout still counts'
// Demo data ignores coordinates; no real location is read in demo mode.
const DEMO_POSITION = { lat: 0, lng: 0, accuracyM: 10 }

/** Status line for the server's check-in answer. The server decides confirmed and points. */
function gymResult(r: CheckIn): Gym {
  if (r.confirmed)
    return {
      status: 'done',
      ok: true,
      text: `At your gym ✓ +${r.points} pts`,
      detail: pointRows(r)
        .map((row) => `${row.label} +${row.pts}`)
        .join(' · '),
    }
  if (r.notConfirmedReason === 'already_checked_in_today')
    return { status: 'done', ok: true, text: 'Checked in today ✓' }
  if (r.notConfirmedReason === 'low_accuracy')
    return { status: 'done', ok: false, text: `Location too rough to confirm${STILL_COUNTS}` }
  return {
    status: 'done',
    ok: false,
    text: `Not at your gym (${Math.round(r.distanceM)} m away)${STILL_COUNTS}`,
  }
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** Live set (F10–F14, F16): camera rep count with fire, or timer + manual count as fallback. */
export function LiveSet() {
  const api = useApi()
  const [phase, setPhase] = useState<Phase>('pick')
  const [exercise, setExercise] = useState<Exercise>('squat')
  /** What the user typed; until then the §6.8 suggestion for their level (never raised by ARC). */
  const [customTarget, setCustomTarget] = useState<number | null>(null)
  const [method, setMethod] = useState<'camera' | 'timer'>('camera')
  const [reps, setReps] = useState(0)
  const [counted, setCounted] = useState(0)
  const [issue, setIssue] = useState<TrackState['issue']>(null)
  const [outOfView, setOutOfView] = useState(false)
  const [run, setRun] = useState<Run>(emptyRun)
  const [face, setFace] = useState<Face>({ status: 'none' })
  const [note, setNote] = useState<string | null>(null)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [duration, setDuration] = useState(0)
  const [lastSetEnd, setLastSetEnd] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [profile, setProfile] = useState<Profile | null>(null)
  const [saving, setSaving] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef(0)
  const trackRef = useRef<TrackState>(initialTrack)
  const poseRef = useRef<PoseFrame | null>(null)

  useEffect(() => {
    api.getProfile().then(setProfile, () => setProfile(null))
    // The pose model is ~10 MB with wasm; start fetching now so Start is quick. Errors surface on Start.
    loadLandmarker().catch(() => {})
  }, [api])

  // Clock for the set and rest timers.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const stop = () => {
    cancelAnimationFrame(rafRef.current)
    stopCamera(streamRef.current)
    streamRef.current = null
  }
  useEffect(() => stop, [])

  function reset(m: 'camera' | 'timer') {
    trackRef.current = initialTrack
    poseRef.current = null
    setMethod(m)
    setReps(0)
    setCounted(0)
    setIssue(null)
    setOutOfView(false)
    setRun(emptyRun)
    setFace({ status: 'none' })
    setNote(null)
  }

  function toTimer(message: string | null) {
    stop()
    setMethod('timer')
    setNote(message)
    setStartedAt((t) => t ?? Date.now())
    setPhase('timer')
  }

  function showRep(total: number) {
    setReps(total)
    setCounted(total)
    setRun((r) => onRep(r, Date.now()))
  }

  // Demo mode only: R counts a rep, for scripted e2e runs (a fake camera shows no person).
  const demo = isDemo()
  const [teammate, setTeammate] = useState(demoControls.teammate)
  const scriptedRep = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'r' && e.key !== 'R') return
    trackRef.current = { ...trackRef.current, reps: trackRef.current.reps + 1 }
    showRep(trackRef.current.reps)
  })
  useEffect(() => {
    if (!demo || phase !== 'live') return
    window.addEventListener('keydown', scriptedRep)
    return () => window.removeEventListener('keydown', scriptedRep)
  }, [demo, phase])

  // Workout start also checks the gym visit, once per screen, in parallel with the set.
  // Location is read only on this tap (spec §8); any failure leaves the workout untouched.
  const [gym, setGym] = useState<Gym | null>(null)
  const gymTried = useRef(false)
  async function gymCheck() {
    if (gymTried.current) return
    gymTried.current = true
    const me = profile ?? (await api.getProfile().catch(() => null))
    if (!me) return
    if (!me.locationConsent || !me.gymSaved) return setGym({ status: 'setup' })
    if (!demo && checkedInToday(localDate()))
      return setGym({ status: 'done', ok: true, text: 'Checked in today ✓' })
    setGym({ status: 'checking' })
    try {
      const r = await api.postCheckIn(demo ? DEMO_POSITION : await getPosition())
      rememberCheckIn(r)
      setGym(gymResult(r))
    } catch {
      setGym({ status: 'done', ok: false, text: `Location unavailable${STILL_COUNTS}` })
    }
  }

  // Workout start (spec §6.6): a full liveness check once a day before the first camera set.
  // The server marks the day's session livenessPassed from it. Skipping or failing never blocks.
  async function startCameraSet() {
    void gymCheck()
    const me = profile ?? (await api.getProfile().catch(() => null))
    if (me?.faceConsent && me.faceEnrolled && !livenessDone(localDate())) setPhase('liveness')
    else await runCameraSet()
  }

  async function afterLiveness(sessionId: string | null) {
    markLiveness(localDate())
    if (sessionId) await api.verifyFace({ kind: 'liveness', sessionId }).catch(() => null)
    await runCameraSet()
  }

  async function runCameraSet() {
    reset('camera')
    setPhase('starting')
    const video = videoRef.current
    try {
      if (!video) throw new Error('no video element')
      streamRef.current = await startCamera(video)
    } catch {
      return toTimer('Camera isn’t available, so use the timer and count by hand.')
    }
    let landmarker: PoseLandmarker
    try {
      landmarker = await loadLandmarker()
    } catch {
      return toTimer('The pose model couldn’t load, so use the timer and count by hand.')
    }
    // Face check before the set: one still frame. A failure never blocks the set.
    // A quick tap can beat the mount-time profile load, so fetch it here if needed.
    const me = profile ?? (await api.getProfile().catch(() => null))
    if (me?.faceConsent && me.faceEnrolled) {
      setFace({ status: 'checking' })
      const still = captureStill(video)
      try {
        if (!still) throw new Error('no frame')
        setFace({
          status: 'done',
          ...(await api.verifyFace({ kind: 'still', imageBase64: still })),
        })
      } catch {
        setFace({
          status: 'done',
          faceCheckId: '',
          passed: false,
          reason: 'check_error',
          validOn: '',
        })
      }
    }
    setStartedAt(Date.now())
    setPhase('live')
    const loop = () => {
      if (video.readyState >= 2) {
        const res = landmarker.detectForVideo(video, performance.now())
        const t = track(trackRef.current, exercise, res.landmarks, Date.now())
        trackRef.current = t
        // Flames follow one person only; with none or two in view the last pose goes stale.
        if (res.landmarks.length === 1)
          poseRef.current = {
            landmarks: res.landmarks[0]!,
            videoWidth: video.videoWidth,
            videoHeight: video.videoHeight,
            at: Date.now(),
          }
        if (t.repNow) showRep(t.reps)
        if (t.issue) setIssue(t.issue)
        setOutOfView(t.outOfView) // same value: React skips the re-render
      }
      rafRef.current = requestAnimationFrame(loop)
    }
    rafRef.current = requestAnimationFrame(loop)
  }

  function finish() {
    stop()
    setDuration(startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0)
    setPhase('review')
  }

  async function save() {
    setSaving(true)
    const end = Date.now()
    const faceCheckId = face.status === 'done' && face.faceCheckId ? face.faceCheckId : undefined
    const set: SetInput = {
      exercise,
      reps,
      durationSec: duration,
      restSec:
        lastSetEnd && startedAt ? Math.max(0, Math.round((startedAt - lastSetEnd) / 1000)) : 0,
      corrected: method === 'camera' && reps !== counted,
      method,
      ...(method === 'camera' && faceCheckId ? { faceCheckId } : {}),
      ...(method === 'camera' && issue ? { trackingIssue: issue } : {}),
    }
    const where = await addSet(api, localDate(), set)
    setSaving(false)
    setLastSetEnd(end)
    setStartedAt(null)
    setNote(
      where === 'posted'
        ? 'Set added to today’s log.'
        : 'Set saved on this phone. It’s sent when you save today’s log.',
    )
    setPhase('pick')
  }

  const ex = EXERCISES.find((e) => e.key === exercise)!
  // §6.9: the plan's reps for this exercise; otherwise the §6.8 level suggestion.
  const planned = profile?.currentGoal?.plan?.find((p) => p.exercise === exercise)?.reps
  const target =
    customTarget ?? planned ?? suggestedTarget(exercise, profile?.fitnessLevel ?? undefined)
  const elapsed = startedAt ? Math.round((now - startedAt) / 1000) : 0
  const faceBadge =
    face.status === 'checking'
      ? 'Checking face…'
      : face.status === 'done'
        ? face.passed
          ? '✓ Verified'
          : UNVERIFIED_TEXT[face.reason ?? 'check_error']
        : null

  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="stat text-5xl">Live set</h1>

      {gym?.status === 'setup' && (
        <Link
          to="/setup"
          data-testid="gym-status"
          data-state="setup"
          className="text-sm text-primary"
        >
          Save your gym in Setup to verify visits
        </Link>
      )}
      {gym && gym.status !== 'setup' && (
        <p
          role="status"
          data-testid="gym-status"
          data-state={gym.status === 'checking' ? 'checking' : gym.ok ? 'ok' : 'not-confirmed'}
          className={`rounded-lg p-2 text-sm ${gym.status === 'done' && gym.ok ? 'bg-primary/10 font-semibold' : 'bg-surface'}`}
        >
          {gym.status === 'checking' ? 'Checking you’re at the gym…' : gym.text}
          {gym.status === 'done' && gym.detail && (
            <span className="block text-xs font-normal text-muted">{gym.detail}</span>
          )}
        </p>
      )}

      {phase === 'liveness' && (
        <>
          <p>
            A quick face check starts today’s workout, so your sets can count on the leaderboard.
          </p>
          <Liveness onDone={afterLiveness} onCancel={() => afterLiveness(null)} />
        </>
      )}

      {phase === 'pick' && (
        <>
          {note && (
            <p role="status" data-testid="set-note" className="rounded-lg bg-surface p-3">
              {note}
            </p>
          )}
          {lastSetEnd && (
            <p data-testid="rest-timer" className="text-muted">
              Resting {mmss(Math.round((now - lastSetEnd) / 1000))}
            </p>
          )}
          <fieldset>
            <legend className="font-semibold">Exercise</legend>
            <div className="mt-1 grid grid-cols-3 gap-2">
              {EXERCISES.map((e) => (
                <button
                  key={e.key}
                  type="button"
                  aria-pressed={exercise === e.key}
                  onClick={() => {
                    setExercise(e.key)
                    setCustomTarget(null) // each exercise starts from its own suggestion
                  }}
                  data-testid={`exercise-${e.key}`}
                  className={`min-h-11 rounded-lg font-semibold ${exercise === e.key ? 'bg-primary text-canvas' : 'bg-surface'}`}
                >
                  {e.label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center justify-between gap-2">
            Target reps
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={500}
              value={target}
              onChange={(e) =>
                setCustomTarget(Math.max(1, Math.min(500, Number(e.target.value) || 1)))
              }
              data-testid="target-reps"
              className="w-24 rounded-lg border border-muted/60 bg-canvas p-2 text-right"
            />
          </label>
          {customTarget === null && (
            <p className="-mt-2 text-sm text-muted" data-testid="target-suggested">
              {planned
                ? 'From your plan. Change it any time.'
                : profile?.fitnessLevel
                  ? 'A starting suggestion for your level. Change it any time.'
                  : 'A starting suggestion. Change it any time, or set your level in Settings.'}
            </p>
          )}
          <p className="text-sm text-muted">{ex.tip}</p>
          {demo && (
            <label className="flex items-center gap-2 rounded-lg bg-surface p-3 text-sm">
              <input
                type="checkbox"
                checked={teammate}
                onChange={(e) => {
                  demoControls.teammate = e.target.checked
                  setTeammate(e.target.checked)
                }}
                data-testid="demo-teammate"
                className="size-5"
              />
              Demo: a teammate is holding the phone (the sample face check won’t match)
            </label>
          )}
          <button
            type="button"
            onClick={startCameraSet}
            data-testid="start-camera"
            className="rounded-xl bg-primary p-4 font-heading text-2xl font-bold italic text-canvas"
          >
            Start with camera
          </button>
          <button
            type="button"
            onClick={() => {
              void gymCheck()
              reset('timer')
              toTimer(null)
            }}
            data-testid="start-timer"
            className="rounded-xl bg-surface p-4 font-semibold"
          >
            Use timer and count by hand
          </button>
          <p className="text-xs text-muted">
            Video stays on this phone. Only one still photo is sent for the face check, if you
            turned that on.
          </p>
          <Link to="/log" className="text-center font-semibold text-primary">
            Done for today? Log workout
          </Link>
        </>
      )}

      <div
        className={`relative overflow-hidden rounded-xl bg-surface ${phase === 'starting' || phase === 'live' ? '' : 'hidden'}`}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          className="aspect-[3/4] w-full -scale-x-100 object-cover"
        />
        {phase === 'live' && (
          <FireCanvas run={run} flare={reps >= target} now={now} target={target} pose={poseRef} />
        )}
        <div className="absolute inset-x-0 top-0 flex justify-between p-3">
          <span data-testid="live-timer-camera">{mmss(elapsed)}</span>
          {faceBadge && (
            <span
              data-testid="face-badge"
              data-passed={face.status === 'done' && face.passed}
              className={`max-w-[70%] rounded-full px-3 py-1 text-sm font-semibold ${face.status === 'done' && face.passed ? 'bg-primary text-canvas' : 'bg-canvas/80'}`}
            >
              {faceBadge}
            </span>
          )}
        </div>
        <p
          data-testid="rep-count"
          aria-live="polite"
          className="absolute inset-x-0 bottom-4 text-center font-heading text-7xl font-bold text-primary [paint-order:stroke_fill] [-webkit-text-stroke:10px_var(--color-canvas)]"
        >
          {phase === 'starting' ? '…' : reps}
        </p>
        {phase === 'live' && outOfView && (
          <p
            role="status"
            data-testid="out-of-view"
            className="absolute inset-x-4 top-1/3 rounded-lg bg-canvas/80 p-2 text-center"
          >
            Step back so your whole body is in view
          </p>
        )}
        {phase === 'starting' && (
          <p className="absolute inset-x-0 top-1/2 text-center" role="status">
            Starting camera and pose model…
          </p>
        )}
      </div>

      {phase === 'live' && (
        <>
          {issue && <p className="text-sm text-secondary">{UNVERIFIED_TEXT[issue]}</p>}
          {reps >= target && (
            <p data-testid="target-reached">Target reached. Finish when you’re ready.</p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={finish}
              data-testid="finish-set"
              className="rounded-xl bg-primary p-4 font-semibold text-canvas"
            >
              Finish set
            </button>
            <button
              type="button"
              onClick={() => toTimer('Camera off. Keep counting by hand.')}
              data-testid="camera-off"
              className="rounded-xl bg-surface p-4 font-semibold"
            >
              Camera off
            </button>
          </div>
        </>
      )}

      {phase === 'timer' && (
        <>
          {note && (
            <p role="status" data-testid="set-note" className="rounded-lg bg-surface p-3">
              {note}
            </p>
          )}
          <p className="text-center font-heading text-5xl font-bold" data-testid="live-timer">
            {mmss(elapsed)}
          </p>
          <RepStepper reps={reps} setReps={setReps} />
          <button
            type="button"
            onClick={finish}
            data-testid="finish-set"
            className="rounded-xl bg-primary p-4 font-semibold text-canvas"
          >
            Finish set
          </button>
        </>
      )}

      {phase === 'review' && (
        <>
          {method === 'camera' && face.status === 'done' && (
            <p
              data-testid="face-result"
              className={`rounded-lg p-3 ${face.passed ? 'bg-primary/10' : 'bg-surface'}`}
            >
              {face.passed
                ? '✓ Face verified. This set can count on the leaderboard.'
                : `${UNVERIFIED_TEXT[face.reason ?? 'check_error']} It still counts in this log; only the leaderboard needs verified sets.`}
            </p>
          )}
          <p>
            {ex.label}, {mmss(duration)}.{' '}
            {method === 'camera' ? 'Fix the count if the camera missed any.' : ''}
          </p>
          <RepStepper reps={reps} setReps={setReps} />
          <button
            type="button"
            disabled={saving}
            onClick={save}
            data-testid="save-set"
            className="rounded-xl bg-primary p-4 font-semibold text-canvas disabled:opacity-60"
          >
            Save set
          </button>
        </>
      )}
    </section>
  )
}

function RepStepper({ reps, setReps }: { reps: number; setReps(n: number): void }) {
  return (
    <div className="flex items-center justify-center gap-6">
      <button
        type="button"
        aria-label="One fewer rep"
        onClick={() => setReps(Math.max(0, reps - 1))}
        data-testid="reps-minus"
        className="size-14 rounded-full bg-surface text-2xl font-bold"
      >
        −
      </button>
      <span className="w-20 text-center font-heading text-5xl font-bold" data-testid="reps-value">
        {reps}
      </span>
      <button
        type="button"
        aria-label="One more rep"
        onClick={() => setReps(Math.min(500, reps + 1))}
        data-testid="reps-plus"
        className="size-14 rounded-full bg-surface text-2xl font-bold"
      >
        +
      </button>
    </div>
  )
}
