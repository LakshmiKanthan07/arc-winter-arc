import { NeedsConfirmation, type AuthService } from './service'

/**
 * Cognito user pool (email + password) via Amplify Auth v6. Amplify is imported lazily so the
 * mock build never loads it. Config comes only from amplify_outputs.json (no secrets in code).
 */
export function cognitoAuth(outputs: Record<string, unknown>): AuthService {
  let ready: Promise<typeof import('aws-amplify/auth')> | null = null
  const auth = () =>
    (ready ??= Promise.all([import('aws-amplify'), import('aws-amplify/auth')]).then(
      ([{ Amplify }, mod]) => {
        Amplify.configure(outputs)
        return mod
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
    async signIn(email, password) {
      const a = await auth()
      const r = await a.signIn({ username: email, password })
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
