import { useId } from 'react'
import './ToggleSwitch.css'

type ToggleSwitchProps = {
  label: string
  description?: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}

export default function ToggleSwitch({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: ToggleSwitchProps) {
  const inputId = useId()
  return (
    <label className={`ob-toggle${disabled ? ' ob-toggle--disabled' : ''}`} htmlFor={inputId}>
      <span className="ob-toggle-copy">
        <strong>{label}</strong>
        {description && <small>{description}</small>}
      </span>
      <input
        id={inputId}
        className="ob-toggle-input"
        type="checkbox"
        role="switch"
        checked={checked}
        aria-checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="ob-toggle-track" aria-hidden="true">
        <span className="ob-toggle-thumb" />
      </span>
    </label>
  )
}
