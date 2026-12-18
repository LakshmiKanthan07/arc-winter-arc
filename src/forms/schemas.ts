import { z } from 'zod'
import { InviteCode, REASON_MAX_LEN, ReasonPreset, SessionStatus } from '../../shared/types'

// Form schemas with friendly messages; enums/limits come from shared/types.ts and
// schemas.test.ts checks every valid form value is also a valid shared input.

export const authSchema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(8, 'Password needs at least 8 characters'),
})

/** Cognito pool policy (Amplify Gen 2 default): 8+ chars, lower, upper, number, symbol. */
export const newPasswordSchema = z
  .string()
  .min(8, 'Password needs at least 8 characters')
  .regex(/[a-z]/, 'Add a lowercase letter')
  .regex(/[A-Z]/, 'Add a capital letter')
  .regex(/[0-9]/, 'Add a number')
  .regex(/[^A-Za-z0-9]/, 'Add a symbol, like ! or #')

export const resetSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from the email'),
  password: newPasswordSchema,
})

export const onboardingSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter your name').max(30, 'Name is 30 characters max'),
    trainingDays: z.array(z.int().min(0).max(6)).min(1, 'Pick at least one training day'),
    weeklyGoal: z.int().min(1, 'Weekly goal is 1–7').max(7, 'Weekly goal is 1–7'),
    dailyGoal: z.int().min(1, 'Daily goal is 1–30 sets').max(30, 'Daily goal is 1–30 sets'),
  })
  .refine((v) => v.weeklyGoal <= v.trainingDays.length, {
    message: 'Weekly goal can’t be more than your training days',
    path: ['weeklyGoal'],
  })

export const REASON_PRESETS = ReasonPreset.options

export const logSchema = z.object({
  status: z.enum(SessionStatus.options, 'Pick how it went'),
  energy: z.int().min(1).max(5),
  motivation: z.int().min(1).max(5),
  sleep: z
    .number('Enter hours slept')
    .min(0, 'Sleep is 0–14 hours')
    .max(14, 'Sleep is 0–14 hours')
    .multipleOf(0.5, 'Use half-hour steps'),
  reasonPreset: z.enum(REASON_PRESETS).optional(),
  reason: z.string().max(REASON_MAX_LEN, `Reason is ${REASON_MAX_LEN} characters max`).optional(),
})

export type LogValues = z.infer<typeof logSchema>

/** First error message per top-level field. */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of err.issues) {
    const key = String(issue.path[0] ?? 'form')
    out[key] ??= issue.message
  }
  return out
}

/** Local calendar date as YYYY-MM-DD (en-CA formats that way). */
export const localDate = (d = new Date()) => d.toLocaleDateString('en-CA')

/** API takes one `reason`: a preset, free text, or both joined (keeps the preset so pain_injury is always seen). */
export const combineReason = (preset?: string, text?: string) =>
  (preset && text ? `${preset}: ${text}` : preset || text)?.slice(0, REASON_MAX_LEN)

const displayName = z
  .string()
  .trim()
  .min(1, 'Enter a display name')
  .max(30, 'Display name is 30 characters max')

export const groupCreateSchema = z.object({
  name: z.string().trim().min(1, 'Enter a group name').max(40, 'Group name is 40 characters max'),
  displayName,
})

export const groupJoinSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => InviteCode.safeParse(v).success, 'Invite codes are 6 letters or numbers'),
  displayName,
})
