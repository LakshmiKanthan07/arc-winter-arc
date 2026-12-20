import { useState, type FormEvent, type ReactNode } from 'react'
import { cmToFtIn, FITNESS_LEVELS, kgToLb, lbToKg } from '../../shared/rules/body'
import type { BodyFields } from '../api/types'
import { LEVEL_TEXT, parseBody, type BodyDraft } from '../lib/body'

const input = 'w-full rounded-lg border border-muted/60 bg-canvas p-3 text-base font-normal'

function draftFrom(b: BodyFields): BodyDraft {
  const ftin = b.heightCm ? cmToFtIn(b.heightCm) : null
  return {
    heightUnit: 'cm',
    cm: b.heightCm?.toString() ?? '',
    ft: ftin?.ft.toString() ?? '',
    inch: ftin?.in.toString() ?? '',
    weightUnit: 'kg',
    weight: b.weightKg?.toString() ?? '',
    birthYear: b.birthYear?.toString() ?? '',
    fitnessLevel: b.fitnessLevel ?? '',
  }
}

/** Two-option unit switch (kg/lb, cm/ft-in). */
function Units<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string
  value: T
  options: [T, string][]
  onChange: (v: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={`${name} unit`} className="flex rounded-lg bg-canvas p-0.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          data-testid={`unit-${v}`}
          onClick={() => onChange(v)}
          className={`min-h-11 min-w-11 rounded-md px-2 text-sm font-semibold ${value === v ? 'bg-line' : 'text-muted'}`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/**
 * Spec §6.8 "About you": height, weight, birth year and fitness level, all optional.
 * kg/lb and cm/ft-in on screen; `onSave` always gets metric (empty fields = null).
 */
export function BodyForm({
  initial,
  onSave,
  submitLabel,
  extra,
}: {
  initial: BodyFields
  onSave: (b: BodyFields) => Promise<void>
  submitLabel: string
  /** A second action under the submit button (Skip, Clear). */
  extra?: ReactNode
}) {
  const [d, setD] = useState<BodyDraft>(() => draftFrom(initial))
  const [errors, setErrors] = useState<Partial<Record<keyof BodyFields, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof BodyDraft) => (v: string) => setD((cur) => ({ ...cur, [k]: v }))

  // Switching units converts what's typed, so nothing is lost.
  function heightUnit(u: BodyDraft['heightUnit']) {
    const parsed = parseBody(d)
    const cm = parsed.ok ? parsed.value.heightCm : null
    const ftin = cm ? cmToFtIn(cm) : null
    setD((cur) => ({
      ...cur,
      heightUnit: u,
      ...(cm && { cm: String(cm), ft: String(ftin!.ft), inch: String(ftin!.in) }),
    }))
  }
  function weightUnit(u: BodyDraft['weightUnit']) {
    if (u === d.weightUnit) return
    const n = Number(d.weight)
    const converted =
      d.weight.trim() && Number.isFinite(n) ? String(u === 'lb' ? kgToLb(n) : lbToKg(n)) : d.weight
    setD((cur) => ({ ...cur, weightUnit: u, weight: converted }))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const parsed = parseBody(d)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    setFormError(null)
    setBusy(true)
    try {
      await onSave(parsed.value)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Couldn’t save. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const err = (k: keyof BodyFields) =>
    errors[k] && (
      <p className="text-sm text-secondary" data-testid={`body-error-${k}`}>
        {errors[k]}
      </p>
    )

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4" data-testid="body-form">
      <fieldset className="flex flex-col gap-1">
        <legend className="sr-only">Height</legend>
        <div className="flex items-center justify-between gap-2">
          <span aria-hidden className="font-semibold">
            Height
          </span>
          <Units
            name="Height"
            value={d.heightUnit}
            options={[
              ['cm', 'cm'],
              ['ftin', 'ft/in'],
            ]}
            onChange={heightUnit}
          />
        </div>
        {d.heightUnit === 'cm' ? (
          <label className="flex flex-col gap-1 text-sm">
            Centimetres
            <input
              inputMode="numeric"
              value={d.cm}
              onChange={(e) => set('cm')(e.target.value)}
              data-testid="body-height-cm"
              className={input}
            />
          </label>
        ) : (
          <div className="flex gap-2">
            <label className="flex flex-1 flex-col gap-1 text-sm">
              Feet
              <input
                inputMode="numeric"
                value={d.ft}
                onChange={(e) => set('ft')(e.target.value)}
                data-testid="body-height-ft"
                className={input}
              />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm">
              Inches
              <input
                inputMode="numeric"
                value={d.inch}
                onChange={(e) => set('inch')(e.target.value)}
                data-testid="body-height-in"
                className={input}
              />
            </label>
          </div>
        )}
        {err('heightCm')}
      </fieldset>

      <fieldset className="flex flex-col gap-1">
        <legend className="sr-only">Weight</legend>
        <div className="flex items-center justify-between gap-2">
          <span aria-hidden className="font-semibold">
            Weight
          </span>
          <Units
            name="Weight"
            value={d.weightUnit}
            options={[
              ['kg', 'kg'],
              ['lb', 'lb'],
            ]}
            onChange={weightUnit}
          />
        </div>
        <label className="flex flex-col gap-1 text-sm">
          {d.weightUnit === 'kg' ? 'Kilograms' : 'Pounds'}
          <input
            inputMode="decimal"
            value={d.weight}
            onChange={(e) => set('weight')(e.target.value)}
            data-testid="body-weight"
            className={input}
          />
        </label>
        {err('weightKg')}
      </fieldset>

      <label className="flex flex-col gap-1 font-semibold">
        Birth year
        <input
          inputMode="numeric"
          value={d.birthYear}
          onChange={(e) => set('birthYear')(e.target.value)}
          data-testid="body-birth-year"
          className={input}
        />
      </label>
      {err('birthYear')}

      <fieldset className="flex flex-col gap-1">
        <legend className="font-semibold">Fitness level</legend>
        <p className="text-sm text-muted">
          Sets the starting rep target in Live set. You can always change it.
        </p>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {[...FITNESS_LEVELS, ''].map((lv) => (
            <label
              key={lv || 'none'}
              className={`flex min-h-11 items-center justify-center rounded-lg border text-sm font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary ${d.fitnessLevel === lv ? 'border-primary bg-primary text-canvas' : 'border-muted/60 bg-surface'}`}
            >
              <input
                type="radio"
                name="fitnessLevel"
                value={lv}
                checked={d.fitnessLevel === lv}
                onChange={() => set('fitnessLevel')(lv)}
                data-testid={`body-level-${lv || 'none'}`}
                className="sr-only"
              />
              {lv ? LEVEL_TEXT[lv as keyof typeof LEVEL_TEXT] : 'Not set'}
            </label>
          ))}
        </div>
      </fieldset>

      {formError && (
        <p role="alert" data-testid="body-form-error" className="text-secondary">
          {formError}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        data-testid="body-save"
        className="min-h-11 rounded-lg bg-primary p-3 font-semibold text-canvas disabled:opacity-60"
      >
        {busy ? 'Saving…' : submitLabel}
      </button>
      {extra}
    </form>
  )
}
