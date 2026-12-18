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
  signIn(email: string, password: string): Promise<AuthUser>
  /** The signed-in user from a previous visit, or null. */
  currentUser(): Promise<AuthUser | null>
  signOut(): Promise<void>
  /** Deletes the Cognito account (Amplify deleteUser) after DELETE /me. */
  deleteAccount(): Promise<void>
  /** Bearer token for the API (Cognito ID token). */
  getToken(): Promise<string | null>
}

/** Mock: accepts any well-formed input, holds the session in memory only (no credentials stored). */
export function mockAuth(): AuthService {
  return {
    signUp: async () => ({ needsConfirmation: false }),
    confirmSignUp: async () => {},
    signIn: async (email) => ({ email }),
    currentUser: async () => null,
    signOut: async () => {},
    deleteAccount: async () => {},
    getToken: async () => 'mock-token',
  }
}

/** Thrown by signIn when the account exists but its email code was never entered. */
export class NeedsConfirmation extends Error {
  constructor() {
    super('Enter the code we emailed you to finish signing up.')
  }
}
