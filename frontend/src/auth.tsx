import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { ApiError, getData, loginAccount, logoutAccount, updateAccount, type Account, type Credentials } from './api'

type SessionState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'guest'; signedOut?: true }
  | { status: 'authenticated'; account: Account }

interface AuthContextValue {
  session: SessionState
  checking: boolean
  retrySession: () => void
  signIn: (input: Credentials) => Promise<Account>
  signOut: () => Promise<void>
  expireSession: () => void
  saveProfile: (displayName: string) => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const { key } = useLocation()
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [checkedKey, setCheckedKey] = useState<string>()
  const pendingCheck = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    pendingCheck.current = controller

    function finish(value: SessionState) {
      if (controller.signal.aborted) return
      setSession(value)
      setCheckedKey(key)
    }

    getData<Account>('/auth/me', controller.signal).then(
      (account) => finish({ status: 'authenticated', account }),
      (error: unknown) => {
        finish({ status: error instanceof ApiError && error.status === 401 ? 'guest' : 'error' })
      },
    )

    return () => controller.abort()
  }, [attempt, key])

  function retrySession() {
    setSession({ status: 'loading' })
    setAttempt((value) => value + 1)
  }

  const expireSession = useCallback(() => {
    pendingCheck.current?.abort()
    setSession({ status: 'guest' })
  }, [])

  async function signIn(input: Credentials) {
    const account = await loginAccount(input)
    setSession({ status: 'authenticated', account })
    return account
  }

  async function signOut() {
    try {
      await logoutAccount()
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error
    }
    pendingCheck.current?.abort()
    setSession({ status: 'guest', signedOut: true })
  }

  async function saveProfile(displayName: string) {
    if (session.status !== 'authenticated') return
    const accountId = session.account.id
    try {
      const account = await updateAccount(displayName)
      setSession((current) => current.status === 'authenticated' && current.account.id === accountId
        ? { status: 'authenticated', account }
        : current)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSession((current) => current.status === 'authenticated' && current.account.id === accountId
          ? { status: 'guest' }
          : current)
      }
      throw error
    }
  }

  return <AuthContext.Provider value={{ session, checking: checkedKey !== key, retrySession, signIn, signOut, expireSession, saveProfile }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('Missing AuthProvider')
  return value
}

export function landingPath(role: Account['role'], from: unknown): string {
  if (typeof from === 'string' && from.length <= 2048) {
    if (/^\/profile(?:\/edit)?(?:\?[^#]*)?$/.test(from)) return from
    if (role === 'USER' && /^\/user\/(?:bookings(?:\/[a-z0-9_-]{1,120})?|(?:parking|charging)(?:\/reservations(?:\/[a-z0-9_-]{1,120})?)?|payments(?:\/(?:parking|charging|rental)\/[a-z0-9_-]{1,120})?|(?:notifications|incidents)(?:\/[a-z0-9_-]{1,120})?)(?:\?[^#]*)?$/i.test(from)) return from
    if (role === 'OPERATOR' && /^\/operator(?:\/(?:statistics|tariffs|charging|simulation|(?:hubs|incidents|transfers|notices)(?:\/[a-z0-9_-]{1,120})?|resources(?:\/(?:vehicle|parking_bay|charger)\/[a-z0-9_-]{1,120})?))?(?:\?[^#]*)?$/i.test(from)) return from
  }
  return role === 'OPERATOR' ? '/operator' : '/user'
}
