import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { getPageLoadState, subscribeToPageRequests } from '../lib/pageLoadMonitor'
import '../GlobalLoadingOverlay.css'

type LoadingPhase = 'intro' | 'skeleton' | 'error' | 'hidden'

const INTRO_FIRST_VISIT_MS = 390
const INTRO_NAVIGATION_MS = 180
const START_REQUEST_GRACE_MS = 220
const MIN_SKELETON_VISIBLE_MS = 320
const NETWORK_IDLE_STABLE_MS = 450
const MAX_LOADING_MS = 20000

/**
 * Global loader for customer and admin routes.
 * The skeleton remains visible while fetch requests are active. Offline state
 * and rejected fetch requests show a retry message instead of being mistaken
 * for a successful idle network.
 */
export default function GlobalLoadingOverlay() {
  const location = useLocation()
  const [phase, setPhase] = useState<LoadingPhase>('intro')
  const [pendingCount, setPendingCount] = useState(() => getPageLoadState().pendingRequests)
  const [errorCopy, setErrorCopy] = useState('Periksa koneksi internet, lalu coba muat ulang halaman.')
  const firstVisitRef = useRef(true)

  useLayoutEffect(() => {
    let cancelled = false
    let currentPhase: LoadingPhase = 'intro'
    let skeletonStartedAt = 0
    let introTimer: number | null = null
    let graceTimer: number | null = null
    let idleTimer: number | null = null
    let maxTimer: number | null = null
    const baselineFailureVersion = getPageLoadState().failureVersion
    let connectionProblem = !getPageLoadState().isOnline

    const clearTimer = (timer: number | null) => {
      if (timer !== null) window.clearTimeout(timer)
    }

    const changePhase = (next: LoadingPhase) => {
      if (cancelled) return
      currentPhase = next
      setPhase(next)
    }

    const clearIdleTimer = () => {
      clearTimer(idleTimer)
      idleTimer = null
    }

    const showConnectionError = (message?: string | null) => {
      connectionProblem = true
      if (message) {
        setErrorCopy('Koneksi ke server terputus atau permintaan data gagal. Periksa internet, lalu coba lagi.')
      } else {
        setErrorCopy('Koneksi internet tidak tersedia. Sambungkan kembali internet, lalu coba lagi.')
      }
      clearIdleTimer()
      changePhase('error')
    }

    const completeWhenIdle = () => {
      if (cancelled || currentPhase !== 'skeleton') return

      const state = getPageLoadState()
      setPendingCount(state.pendingRequests)

      if (!state.isOnline || state.failureVersion > baselineFailureVersion || connectionProblem) {
        showConnectionError(state.lastFailureMessage)
        return
      }

      if (state.pendingRequests > 0) {
        clearIdleTimer()
        return
      }

      if (idleTimer !== null) return

      const elapsed = Date.now() - skeletonStartedAt
      const minimumRemaining = Math.max(0, MIN_SKELETON_VISIBLE_MS - elapsed)
      const waitMs = Math.max(NETWORK_IDLE_STABLE_MS, minimumRemaining)

      idleTimer = window.setTimeout(() => {
        idleTimer = null
        if (cancelled || currentPhase !== 'skeleton') return

        const latest = getPageLoadState()
        if (!latest.isOnline || latest.failureVersion > baselineFailureVersion || connectionProblem) {
          showConnectionError(latest.lastFailureMessage)
        } else if (latest.pendingRequests === 0) {
          changePhase('hidden')
        } else {
          completeWhenIdle()
        }
      }, waitMs)
    }

    const unsubscribe = subscribeToPageRequests((state) => {
      setPendingCount(state.pendingRequests)

      if (!state.isOnline) {
        showConnectionError(null)
        return
      }

      if (state.failureVersion > baselineFailureVersion) {
        showConnectionError(state.lastFailureMessage)
        return
      }

      if (state.pendingRequests > 0) {
        clearIdleTimer()
      } else if (currentPhase === 'skeleton') {
        completeWhenIdle()
      }
    })

    // Do not leave the intro visible if the browser already knows it is offline.
    if (connectionProblem) {
      showConnectionError(null)
    } else {
      changePhase('intro')
    }

    const introDuration = firstVisitRef.current ? INTRO_FIRST_VISIT_MS : INTRO_NAVIGATION_MS
    firstVisitRef.current = false

    if (!connectionProblem) {
      introTimer = window.setTimeout(() => {
        if (cancelled || connectionProblem) return
        skeletonStartedAt = Date.now()
        changePhase('skeleton')
        graceTimer = window.setTimeout(() => completeWhenIdle(), START_REQUEST_GRACE_MS)
      }, introDuration)
    }

    // A genuinely pending request gets a retry state after the safety limit.
    maxTimer = window.setTimeout(() => {
      if (cancelled || currentPhase === 'hidden' || currentPhase === 'error') return
      const state = getPageLoadState()
      if (!state.isOnline || state.failureVersion > baselineFailureVersion) {
        showConnectionError(state.lastFailureMessage)
      } else if (state.pendingRequests > 0) {
        setErrorCopy('Server masih membutuhkan waktu untuk merespons. Periksa koneksi, lalu coba lagi.')
        changePhase('error')
      } else if (currentPhase === 'skeleton') {
        completeWhenIdle()
      }
    }, MAX_LOADING_MS)

    return () => {
      cancelled = true
      clearTimer(introTimer)
      clearTimer(graceTimer)
      clearTimer(idleTimer)
      clearTimer(maxTimer)
      unsubscribe()
    }
  }, [location.pathname, location.search, location.hash])

  if (phase === 'hidden') return null

  if (phase === 'error') {
    return (
      <div className="ob-global-loading ob-global-loading--error" role="alert" aria-live="assertive">
        <div className="ob-global-loading__error-card">
          <div className="ob-global-loading__error-mark" aria-hidden="true">!</div>
          <p className="ob-global-loading__brand">ONONAN BATIK</p>
          <h2>Koneksi belum siap.</h2>
          <p className="ob-global-loading__error-copy">{errorCopy}</p>
          <div className="ob-global-loading__error-actions">
            <button
              type="button"
              className="ob-global-loading__retry"
              onClick={() => window.location.reload()}
            >
              Coba lagi
            </button>
          </div>
          <span className="ob-global-loading__pending">
            {typeof navigator !== 'undefined' && !navigator.onLine
              ? 'Browser mendeteksi koneksi internet terputus.'
              : pendingCount > 0
                ? `Permintaan data yang masih berjalan: ${pendingCount}`
                : 'Permintaan data gagal diselesaikan.'}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`ob-global-loading ob-global-loading--${phase}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Memuat halaman dan data Ononan Batik"
    >
      {phase === 'intro' ? (
        <div className="ob-global-loading__content">
          <div className="ob-global-loading__visual" aria-hidden="true">
            <svg className="ob-global-loading__hanger" viewBox="0 0 96 76" fill="none">
              <path
                d="M48 14c0-6.3 4.3-10.5 10.1-10.5 5.1 0 8.8 3.5 8.8 8.2 0 5.7-5.2 7.8-11.3 11.1L8.4 47.1c-5.3 2.9-3.4 9.7 2.7 9.7h73.8c6.1 0 8-6.8 2.7-9.7L48 29.2"
                stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
              />
              <path d="M22 57v8M74 57v8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <span className="ob-global-loading__spinner" />
          </div>
          <p className="ob-global-loading__brand">ONONAN BATIK</p>
          <p className="ob-global-loading__message">Menyiapkan halaman</p>
          <div className="ob-global-loading__track" aria-hidden="true"><span /></div>
        </div>
      ) : (
        <div className="ob-global-skeleton" aria-hidden="true">
          <div className="ob-skeleton__topbar">
            <span className="ob-skeleton__logo shimmer" />
            <div className="ob-skeleton__nav">
              <span className="shimmer" /><span className="shimmer" /><span className="shimmer" /><span className="shimmer" />
            </div>
            <span className="ob-skeleton__menu shimmer" />
          </div>

          <div className="ob-skeleton__hero">
            <div className="ob-skeleton__hero-copy">
              <span className="ob-skeleton__eyebrow shimmer" />
              <span className="ob-skeleton__title shimmer" />
              <span className="ob-skeleton__title ob-skeleton__title--short shimmer" />
              <span className="ob-skeleton__text shimmer" />
              <span className="ob-skeleton__button shimmer" />
            </div>
            <span className="ob-skeleton__hero-image shimmer" />
          </div>

          <div className="ob-skeleton__section">
            <span className="ob-skeleton__section-title shimmer" />
            <div className="ob-skeleton__cards">
              <span className="ob-skeleton__card shimmer" />
              <span className="ob-skeleton__card shimmer" />
              <span className="ob-skeleton__card shimmer" />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
