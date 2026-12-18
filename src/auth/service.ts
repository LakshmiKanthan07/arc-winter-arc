export interface User {
  email: string
  onboarded: boolean
}

export interface AuthUser {
  email: string
}

/** What the UI needs from auth. Cognito (cognito.ts) and the mock both implement it. */
export interface AuthService {
  /** needsConfirmation: Cognito emailed a code that confirmSignUp must receive. */
  signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }>
  confirmSignUp(email: string, code: string): Promise<void>
  /** Emails a new sign-up code. Cognito may say the user doesn't exist; the UI must not reveal that. */
  resendSignUpCode(email: string): Promise<void>
  signIn(email: string, password: string): Promise<AuthUser>
  /** The signed-in user from a previous visit, or null. */
  currentUser(): Promise<AuthUser | null>
  signOut(): Promise<void>
  /** Deletes the Cognito account (Amplify deleteUser) after DELETE /me. */
  deleteAccount(): Promise<void>
  /** Bearer token for the API (Cognito ID token). */
  getToken(): Promise<string | null>
  /** Emails a reset code. Cognito may say the user doesn't exist; the UI must not reveal that. */
  resetPassword(email: string): Promise<void>
  confirmResetPassword(email: string, code: string, newPassword: string): Promise<void>
}

/** Mock reset code. Test value only, not a credential. */
export const MOCK_RESET_CODE = '123456'

/** An error carrying a Cognito exception name, as Amplify throws them. */
function cognitoError(name: string, message: string) {
  return Object.assign(new Error(message), { name })
}

/** Mock: accepts any well-formed input, holds the session in memory only (no credentials stored). */
export function mockAuth(): AuthService {
  return {
    // Test hooks for e2e: "+exists" / "+unconfirmed" in the email act like those Cognito accounts.
    signUp: async (email) => {
      if (email.includes('+exists'))
        throw cognitoError('UsernameExistsException', 'User already exists')
      return { needsConfirmation: false }
    },
    confirmSignUp: async () => {},
    resendSignUpCode: async () => {},
    signIn: async (email) => {
      if (email.includes('+unconfirmed')) throw new NeedsConfirmation()
      return { email }
    },
    currentUser: async () => null,
    signOut: async () => {},
    deleteAccount: async () => {},
    getToken: async () => 'mock-token',
    resetPassword: async () => {},
    confirmResetPassword: async (_email, code) => {
      if (code !== MOCK_RESET_CODE)
        throw cognitoError('CodeMismatchException', 'Invalid verification code provided')
    },
  }
}

/** Thrown by signIn when the account exists but its email code was never entered. */
export class NeedsConfirmation extends Error {
  constructor() {
    super('Enter the code we emailed you to finish signing up.')
  }
}

/** The auth library's file is gone after a redeploy and a reload didn't fix it. */
export class AppUpdated extends Error {
  name = 'AppUpdated'
  constructor() {
    super('The app was updated. Please reload the page.')
  }
}
