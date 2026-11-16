import { useEffect, useRef, useState } from 'react'

type TurnstileRenderOptions = {
  sitekey: string
  theme?: 'light' | 'dark' | 'auto'
  callback: (token: string) => void
  'expired-callback'?: () => void
  'error-callback'?: () => void
}

type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string
  reset: (widgetId?: string) => void
  remove: (widgetId?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

type Props = {
  siteKey: string
  resetKey: number
  onToken: (token: string) => void
}

const SCRIPT_SELECTOR = 'script[data-ononan-turnstile="true"]'
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

export default function TurnstileChallenge({ siteKey, resetKey, onToken }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const widgetIdRef = useRef<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let cancelled = false
    let script: HTMLScriptElement | null = document.querySelector<HTMLScriptElement>(SCRIPT_SELECTOR)

    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile || widgetIdRef.current) return
      try {
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: 'light',
          callback: (token) => {
            onToken(token)
            setStatus('ready')
          },
          'expired-callback': () => {
            onToken('')
            setStatus('ready')
          },
          'error-callback': () => {
            onToken('')
            setStatus('error')
          },
        })
        setStatus('ready')
      } catch (error) {
        console.error('Widget Turnstile gagal dibuat:', error)
        setStatus('error')
      }
    }

    const handleLoad = () => renderWidget()
    const handleError = () => { if (!cancelled) setStatus('error') }

    if (window.turnstile) {
      renderWidget()
    } else {
      if (!script) {
        script = document.createElement('script')
        script.src = SCRIPT_URL
        script.async = true
        script.defer = true
        script.dataset.ononanTurnstile = 'true'
      }
      script.addEventListener('load', handleLoad)
      script.addEventListener('error', handleError)
      if (!script.isConnected) document.head.appendChild(script)
    }

    return () => {
      cancelled = true
      script?.removeEventListener('load', handleLoad)
      script?.removeEventListener('error', handleError)
      if (widgetIdRef.current && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current)
        widgetIdRef.current = null
      }
    }
  }, [siteKey, onToken])

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current)
      onToken('')
    }
  }, [resetKey, onToken])

  return (
    <div className="admin-turnstile-wrap">
      <div ref={containerRef} className="admin-turnstile-widget" />
      {status === 'loading' && <span className="admin-turnstile-hint">Memuat verifikasi keamanan...</span>}
      {status === 'error' && <span className="admin-turnstile-hint error">Verifikasi keamanan gagal dimuat. Periksa koneksi atau domain Turnstile.</span>}
    </div>
  )
}
