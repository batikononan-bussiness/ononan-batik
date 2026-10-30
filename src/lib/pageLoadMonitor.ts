/**
 * Tracks browser fetch requests and browser online/offline state.
 * Import this module before the Supabase client is created (from main.tsx).
 */
export type PageLoadState = {
  pendingRequests: number
  failureVersion: number
  lastFailureMessage: string | null
  isOnline: boolean
}

type PageLoadListener = (state: PageLoadState) => void

let pendingRequests = 0
let failureVersion = 0
let lastFailureMessage: string | null = null
let installed = false
const listeners = new Set<PageLoadListener>()

function readState(): PageLoadState {
  return {
    pendingRequests,
    failureVersion,
    lastFailureMessage,
    isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
  }
}

function notifyListeners() {
  const state = readState()
  listeners.forEach((listener) => {
    try {
      listener(state)
    } catch (error) {
      // A listener must never break the application's fetch flow.
      console.error('Ononan page-load listener error:', error)
    }
  })
}

export function getPageLoadState() {
  return readState()
}

export function subscribeToPageRequests(listener: PageLoadListener) {
  listeners.add(listener)
  listener(readState())
  return () => listeners.delete(listener)
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
}

function installFetchMonitor() {
  if (installed || typeof window === 'undefined' || typeof window.fetch !== 'function') return

  const originalFetch = window.fetch.bind(window)
  installed = true

  window.addEventListener('offline', notifyListeners)
  window.addEventListener('online', notifyListeners)

  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    pendingRequests += 1
    notifyListeners()

    let requestPromise: Promise<Response>
    try {
      requestPromise = originalFetch(input, init)
    } catch (error) {
      pendingRequests = Math.max(0, pendingRequests - 1)
      if (!isAbortError(error)) {
        failureVersion += 1
        lastFailureMessage = error instanceof Error ? error.message : 'Permintaan jaringan gagal.'
      }
      notifyListeners()
      throw error
    }

    return requestPromise
      .catch((error: unknown) => {
        // A cancelled request during route changes is not necessarily a network failure.
        if (!isAbortError(error)) {
          failureVersion += 1
          lastFailureMessage = error instanceof Error ? error.message : 'Tidak dapat menghubungi server.'
        }
        notifyListeners()
        throw error
      })
      .finally(() => {
        pendingRequests = Math.max(0, pendingRequests - 1)
        notifyListeners()
      })
  }) as typeof window.fetch
}

installFetchMonitor()
