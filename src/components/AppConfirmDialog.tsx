import { useEffect, useId, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import './AppConfirmDialog.css'

export type AppConfirmTone = 'danger' | 'warning' | 'success' | 'neutral'
export type AppConfirmIcon = 'trash' | 'archive' | 'receipt' | 'truck' | 'restore' | 'alert' | 'check' | 'package'

export type AppConfirmOptions = {
  title: string
  description: string
  details?: string | string[]
  confirmLabel?: string
  cancelLabel?: string
  tone?: AppConfirmTone
  icon?: AppConfirmIcon
}

type AppConfirmDialogProps = {
  options: AppConfirmOptions
  onResolve: (confirmed: boolean) => void
}

function DialogIcon({ name }: { name: AppConfirmIcon }) {
  const common = {
    width: 30,
    height: 30,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  }

  switch (name) {
    case 'trash':
      return <svg {...common}><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>
    case 'archive':
      return <svg {...common}><path d="M4 4h16l1 4H3l1-4Z"/><path d="M5 8v12h14V8"/><path d="M9 12h6"/></svg>
    case 'receipt':
      return <svg {...common}><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>
    case 'truck':
      return <svg {...common}><path d="M3 6h11v11H3z"/><path d="M14 10h4l3 3v4h-7z"/><circle cx="7.5" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/></svg>
    case 'restore':
      return <svg {...common}><path d="M4 10a8 8 0 1 1 1 6"/><path d="M4 4v6h6"/><path d="M12 8v4l3 2"/></svg>
    case 'alert':
      return <svg {...common}><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5M12 17h.01"/></svg>
    case 'check':
      return <svg {...common}><path d="m5 12 4 4L19 6"/></svg>
    case 'package':
    default:
      return <svg {...common}><path d="m12 3 8 4.2v9.6L12 21l-8-4.2V7.2L12 3Z"/><path d="m4.5 7.5 7.5 4 7.5-4M12 12v9"/></svg>
  }
}

function AppConfirmDialog({ options, onResolve }: AppConfirmDialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const cancelButtonRef = useRef<HTMLButtonElement>(null)
  const details = Array.isArray(options.details)
    ? options.details
    : options.details ? [options.details] : []

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    cancelButtonRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onResolve(false)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      previousFocus?.focus()
    }
  }, [onResolve])

  return (
    <div
      className="ob-confirm-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onResolve(false)
      }}
    >
      <section
        className={`ob-confirm-dialog ob-confirm-dialog--${options.tone ?? 'neutral'}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <div className={`ob-confirm-icon ob-confirm-icon--${options.tone ?? 'neutral'}`}>
          <DialogIcon name={options.icon ?? 'alert'} />
        </div>
        <h2 id={titleId}>{options.title}</h2>
        <p className="ob-confirm-description" id={descriptionId}>{options.description}</p>
        {details.length > 0 && (
          <div className="ob-confirm-details">
            {details.map((detail, index) => <p key={`${index}-${detail}`}>{detail}</p>)}
          </div>
        )}
        <div className="ob-confirm-actions">
          <button
            ref={cancelButtonRef}
            className="ob-confirm-button ob-confirm-button--secondary"
            type="button"
            onClick={() => onResolve(false)}
          >
            {options.cancelLabel ?? 'Batal'}
          </button>
          <button
            className={`ob-confirm-button ob-confirm-button--primary ob-confirm-button--${options.tone ?? 'neutral'}`}
            type="button"
            onClick={() => onResolve(true)}
          >
            {options.confirmLabel ?? 'Lanjutkan'}
          </button>
        </div>
      </section>
    </div>
  )
}

let dialogIsOpen = false

/** Show a branded, accessible confirmation dialog and resolve to true only when confirmed. */
export function showAppConfirm(options: AppConfirmOptions): Promise<boolean> {
  if (typeof document === 'undefined' || dialogIsOpen) return Promise.resolve(false)

  dialogIsOpen = true
  const host = document.createElement('div')
  host.className = 'ob-confirm-host'
  document.body.appendChild(host)
  const root = createRoot(host)
  const previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'

  return new Promise<boolean>((resolve) => {
    let settled = false
    const finish = (confirmed: boolean) => {
      if (settled) return
      settled = true
      root.unmount()
      host.remove()
      document.body.style.overflow = previousOverflow
      dialogIsOpen = false
      resolve(confirmed)
    }
    root.render(<AppConfirmDialog options={options} onResolve={finish} />)
  })
}
