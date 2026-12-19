// @vitest-environment jsdom
// Spec §6.8 body details across Onboarding, Settings, Progress and Live set.
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import { localDate } from '../forms/schemas'
import { BMI_NOTE } from '../lib/body'
import { renderAt } from '../test-utils'

afterEach(cleanup)

const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } })

async function withBody(b: Record<string, unknown>) {
  const api = mockClient({ delayMs: 0 })
  const p = await api.getProfile()
  await api.putProfile({ ...p, ...b })
  return api
}

test('onboarding: "About you" is optional, private, and saves metric', async () => {
  const api = mockClient({ delayMs: 0 })
  const put = vi.spyOn(api, 'putProfile')
  renderAt('/onboarding', api, { email: 'a@b.co', onboarded: false })
  type('onboarding-name', 'Asha')
  fireEvent.click(screen.getByTestId('onboarding-submit'))
  expect((await screen.findByTestId('body-privacy')).textContent).toMatch(/private to you/)
  fireEvent.click(screen.getByTestId('unit-ftin'))
  type('body-height-ft', '5')
  type('body-height-in', '10')
  fireEvent.click(screen.getByTestId('unit-lb'))
  type('body-weight', '160')
  fireEvent.click(screen.getByTestId('body-level-intermediate'))
  fireEvent.click(screen.getByTestId('body-save'))
  expect(await screen.findByTestId('setup-screen')).toBeTruthy()
  expect(put).toHaveBeenLastCalledWith(
    expect.objectContaining({
      name: 'Asha',
      heightCm: 178,
      weightKg: 72.6,
      birthYear: null,
      fitnessLevel: 'intermediate',
    }),
  )
})

test('onboarding: Skip goes straight to Setup and saves no body details', async () => {
  const api = mockClient({ delayMs: 0 })
  const put = vi.spyOn(api, 'putProfile')
  renderAt('/onboarding', api, { email: 'a@b.co', onboarded: false })
  type('onboarding-name', 'Asha')
  fireEvent.click(screen.getByTestId('onboarding-submit'))
  fireEvent.click(await screen.findByTestId('about-you-skip'))
  expect(await screen.findByTestId('setup-screen')).toBeTruthy()
  expect(put).toHaveBeenCalledOnce()
  expect(put.mock.calls[0]![0]).not.toHaveProperty('heightCm')
})

test('onboarding: out-of-range values are explained, nothing saved', async () => {
  renderAt('/onboarding', mockClient({ delayMs: 0 }), { email: 'a@b.co', onboarded: false })
  type('onboarding-name', 'Asha')
  fireEvent.click(screen.getByTestId('onboarding-submit'))
  await screen.findByTestId('body-height-cm')
  type('body-height-cm', '300')
  fireEvent.click(screen.getByTestId('body-save'))
  expect((await screen.findByTestId('body-error-heightCm')).textContent).toMatch(/100 and 250/)
  expect(screen.queryByTestId('setup-screen')).toBeNull()
})

test('Settings: About you can be edited and cleared', async () => {
  const api = await withBody({
    heightCm: 170,
    weightKg: 65,
    birthYear: 1995,
    fitnessLevel: 'beginner',
  })
  renderAt('/settings', api)
  const values = await screen.findByTestId('about-you-values')
  expect(values.textContent).toMatch(/170 cm.*65 kg.*1995.*Beginner/)
  fireEvent.click(screen.getByTestId('about-you-edit'))
  type('body-weight', '66.5')
  fireEvent.click(screen.getByTestId('body-save'))
  expect((await screen.findByTestId('about-you-values')).textContent).toMatch(/66.5 kg/)
  fireEvent.click(screen.getByTestId('about-you-edit'))
  fireEvent.click(screen.getByTestId('about-you-clear'))
  expect((await screen.findByTestId('about-you-message')).textContent).toBe('Cleared.')
  expect(screen.getByTestId('about-you-values').textContent).not.toMatch(/cm|kg|1995/)
  expect((await api.getProfile()).heightCm).toBeNull()
})

test('Progress: log a weigh-in (today or yesterday); neutral trend with a text alternative', async () => {
  const api = mockClient({ delayMs: 0, weights: [{ date: '2026-12-01', weightKg: 70 }] })
  const put = vi.spyOn(api, 'putWeight')
  renderAt('/progress', api)
  const card = await screen.findByTestId('weight-card')
  await within(card).findByTestId('weight-form')
  fireEvent.click(within(card).getByTestId('weight-day-yesterday'))
  type('weight-input', '70.4')
  fireEvent.click(within(card).getByTestId('weight-log'))
  expect(await within(card).findByTestId('weight-saved')).toBeTruthy()
  const yesterday = new Date(`${localDate()}T12:00:00`)
  yesterday.setDate(yesterday.getDate() - 1)
  expect(put).toHaveBeenCalledWith(yesterday.toLocaleDateString('en-CA'), 70.4)
  const summary = within(within(card).getByTestId('weight-trend')).getByTestId('chart-summary')
  expect(summary.textContent).toMatch(/2 weigh-ins from .* First 70 kg, latest 70.4 kg/)
  expect(card.textContent).not.toMatch(/gain|lose|lost|goal|target|streak|points/i)
  expect(within(card).getByRole('table', { hidden: true })).toBeTruthy()
})

test('Progress: no weigh-ins shows the empty state; BMI hidden without height', async () => {
  renderAt('/progress', mockClient({ delayMs: 0 }))
  expect(await screen.findByTestId('weight-empty')).toBeTruthy()
  expect(screen.queryByTestId('bmi')).toBeNull()
})

test('Progress: BMI is a plain number with the §6.8 note; no categories', async () => {
  renderAt('/progress', await withBody({ heightCm: 180, weightKg: 81, birthYear: 1990 }))
  const b = await screen.findByTestId('bmi')
  expect(b.textContent).toBe(`BMI 25${BMI_NOTE}`)
  expect(b.textContent).not.toMatch(/over|under|normal|obese|healthy/i)
})

test('Progress: under 18, BMI is replaced by the "adult BMI doesn’t apply" note', async () => {
  const year = Number(localDate().slice(0, 4))
  renderAt('/progress', await withBody({ heightCm: 165, weightKg: 55, birthYear: year - 15 }))
  expect((await screen.findByTestId('bmi-under-18')).textContent).toMatch(/Adult BMI doesn’t apply/)
  expect(screen.queryByTestId('bmi')).toBeNull()
})

test('Live set: the default target comes from the fitness level and stays editable', async () => {
  renderAt('/live', await withBody({ fitnessLevel: 'intermediate' }))
  const t = (await screen.findByTestId('target-reps')) as HTMLInputElement
  await vi.waitFor(() => expect(t.value).toBe('12')) // squats, intermediate
  fireEvent.click(screen.getByTestId('exercise-pushup'))
  expect(t.value).toBe('10')
  type('target-reps', '7')
  expect(t.value).toBe('7')
  expect(screen.queryByTestId('target-suggested')).toBeNull()
})

test('Live set: no level → the beginner suggestion', async () => {
  renderAt('/live')
  const t = (await screen.findByTestId('target-reps')) as HTMLInputElement
  await vi.waitFor(() => expect(t.value).toBe('8'))
})
