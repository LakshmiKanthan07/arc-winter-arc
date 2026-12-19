import { isChunkError, reloadOnceForChunk } from '../lib/chunk'
import { AppUpdated, NeedsConfirmation, type AuthService } from './service'

/**
 * Cognito user pool (email + password) via Amplify Auth v6. Amplify is imported lazily so the
 * mock build never loads it. Config comes only from amplify_outputs.json (no secrets in code).
 */
const loadAmplify = () => Promise.all([import('aws-amplify'), import('aws-amplify/auth')])

export function cognitoAuth(
  outputs: Record<string, unknown>,
  load: typeof loadAmplify = loadAmplify, // tests pass a failing loader
): AuthService {
  let ready: Promise<typeof import('aws-amplify/auth')> | null = null
  const auth = () =>
    (ready ??= load().then(
      ([{ Amplify }, mod]) => {
        Amplify.configure(outputs)
        return mod
      },
      (e: unknown) => {
        ready = null // never cache a failed import: the next tap tries again
        if (!isChunkError(e)) throw e
        // An old page after a redeploy: its auth file is gone. Reload once to get the new build.
        reloadOnceForChunk()
        throw new AppUpdated()
      },
    ))

  return {
    async signUp(email, password) {
      const a = await auth()
      const r = await a.signUp({
        username: email,
        password,
        options: { userAttributes: { email } },
      })
      return { needsConfirmation: r.nextStep.signUpStep === 'CONFIRM_SIGN_UP' }
    },
    async confirmSignUp(email, code) {
      await (await auth()).confirmSignUp({ username: email, confirmationCode: code })
    },
    async resendSignUpCode(email) {
      await (await auth()).resendSignUpCode({ username: email })
    },
    async signIn(email, password) {
      const a = await auth()
      const r = await a.signIn({ username: email, password }).catch(async (e: unknown) => {
        // Stale tokens from an earlier session block a fresh sign-in: clear them, try once more.
        if ((e as Error | null)?.name !== 'UserAlreadyAuthenticatedException') throw e
        await a.signOut()
        return a.signIn({ username: email, password })
      })
      if (r.nextStep.signInStep === 'CONFIRM_SIGN_UP') throw new NeedsConfirmation()
      if (!r.isSignedIn) throw new Error('Sign-in needs another step this app doesn’t support yet.')
      return { email }
    },
    async currentUser() {
      const a = await auth()
      try {
        const attrs = await a.fetchUserAttributes()
        return attrs.email ? { email: attrs.email } : null
      } catch {
        // Tokens that can't fetch the user are stale: drop them so they never block a new login.
        await a.signOut().catch(() => {})
        return null
      }
    },
    async signOut() {
      await (await auth()).signOut()
    },
    async deleteAccount() {
      await (await auth()).deleteUser()
    },
    async resetPassword(email) {
      await (await auth()).resetPassword({ username: email })
    },
    async confirmResetPassword(email, code, newPassword) {
      await (
        await auth()
      ).confirmResetPassword({ username: email, confirmationCode: code, newPassword })
    },
    async getToken() {
      const s = await (await auth()).fetchAuthSession()
      return s.tokens?.idToken?.toString() ?? null
    },
  }
}
