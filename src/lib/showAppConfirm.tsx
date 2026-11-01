import { createRoot } from 'react-dom/client'
import AppConfirmDialog, { type AppConfirmOptions } from '../components/AppConfirmDialog'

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
