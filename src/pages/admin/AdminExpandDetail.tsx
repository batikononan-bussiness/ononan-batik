import type { ReactNode } from 'react'
import './AdminExpandDetail.css'

export function ExpandChevronIcon() {
  return (
    <span className="admin-expand-chevron" aria-hidden="true">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
  )
}

type ExpandToggleButtonProps = {
  isOpen: boolean
  onToggle: () => void
  controlsId?: string
  openLabel?: string
  closeLabel?: string
  compact?: boolean
  className?: string
}

export function ExpandToggleButton({
  isOpen,
  onToggle,
  controlsId,
  openLabel = 'Lihat detail',
  closeLabel = 'Tutup detail',
  compact = false,
  className = '',
}: ExpandToggleButtonProps) {
  return (
    <button
      type="button"
      className={`admin-expand-toggle${isOpen ? ' is-open' : ''}${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`}
      aria-expanded={isOpen}
      aria-controls={controlsId}
      onClick={onToggle}
    >
      <span>{isOpen ? closeLabel : openLabel}</span>
      <ExpandChevronIcon />
    </button>
  )
}

type ExpandBodyProps = {
  isOpen: boolean
  id?: string
  children: ReactNode
  className?: string
}

export function ExpandBody({ isOpen, id, children, className = '' }: ExpandBodyProps) {
  return (
    <div
      id={id}
      className={`admin-expand-body${isOpen ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
      aria-hidden={!isOpen}
      inert={!isOpen || undefined}
    >
      <div className="admin-expand-body-inner">
        <div className="admin-expand-content">{children}</div>
      </div>
    </div>
  )
}
