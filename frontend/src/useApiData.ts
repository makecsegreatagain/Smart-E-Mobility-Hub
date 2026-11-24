import { useEffect, useState } from 'react'
import { getData, postData } from './api'

type RequestState<T> = { status: 'loading' } | { status: 'success'; data: T } | { status: 'error'; error: unknown }
type Retry = { retry: () => void }

export function useApiData<T>(path: string, body?: string): RequestState<T> & Retry
export function useApiData<T>(path: string | null, body?: string): (RequestState<T> | { status: 'idle' }) & Retry
export function useApiData<T>(path: string | null, body?: string) {
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<{ path: string; body?: string; attempt: number; state: RequestState<T> }>()

  useEffect(() => {
    if (path === null) return
    const controller = new AbortController()
    const request = body === undefined ? getData<T>(path, controller.signal) : postData<T>(path, body, controller.signal)

    request.then(
      (data) => {
        if (!controller.signal.aborted) setSettled({ path, body, attempt, state: { status: 'success', data } })
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setSettled({ path, body, attempt, state: { status: 'error', error } })
      },
    )

    return () => controller.abort()
  }, [path, body, attempt])

  const state: RequestState<T> | { status: 'idle' } = path === null ? { status: 'idle' }
    : settled?.path === path && settled.body === body && settled.attempt === attempt ? settled.state
      : { status: 'loading' }

  return { ...state, retry: () => setAttempt((value) => value + 1) }
}
